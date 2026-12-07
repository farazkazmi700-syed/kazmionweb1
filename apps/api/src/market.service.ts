import { createHmac } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { MarketEntity, Plan } from '@prisma/client'
import { normalizeKeyword, plans, trendDelta } from '@sellerscope/shared'
import type {
  KeywordDetails,
  MarketLibrary,
  MarketOpportunity,
  MarketPage,
  MarketProduct,
  MarketShopDetail,
  MarketShopSummary,
  ProductDetail,
  ProductSearch,
  ShopSearch,
} from '@sellerscope/shared'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { problem } from './http.js'
import { Database } from './infra.js'
import { KeywordsService } from './keywords.service.js'
import { demoAffinity, demoMarket } from './market-demo.js'
import { MarketProvider } from './market-provider.js'

const pageSize = 25
const monthMs = 30.4375 * 86_400_000
const absent = () =>
  problem(404, 'MARKET_ITEM_NOT_FOUND', 'This item is unavailable.')
const restricted = () =>
  problem(
    403,
    'MARKET_PLAN_REQUIRED',
    'This item is unavailable for the current plan or search.',
  )
const monthsOld = (date: string | null) =>
  date ? Math.max(0, (Date.now() - Date.parse(date)) / monthMs) : null
const cents = (price: MarketProduct['price']) =>
  price?.currency === 'USD' ? price.minor : null
const compareNumber = (
  a: number | null,
  b: number | null,
  order: 'asc' | 'desc',
) =>
  a === null
    ? b === null
      ? 0
      : 1
    : b === null
      ? -1
      : order === 'asc'
        ? a - b
        : b - a
const shopSort = (row: MarketShopSummary, sort: ShopSearch['sort']) => {
  switch (sort) {
    case 'sales':
      return row.sales
    case 'revenue':
      return cents(row.revenue)
    case 'reviews':
      return row.reviews
    case 'newest':
      return row.createdAt ? Date.parse(row.createdAt) : null
    default:
      return null
  }
}
const productSort = (row: MarketProduct, sort: ProductSearch['sort']) => {
  switch (sort) {
    case 'price':
      return cents(row.price)
    case 'sales':
      return row.sales
    case 'revenue':
      return cents(row.revenue)
    case 'favorites':
      return row.favorites
    case 'reviews':
      return row.reviews
    case 'newest':
      return row.createdAt ? Date.parse(row.createdAt) : null
    case 'demand':
      return row.demand
    case 'visibility':
      return row.visibility
    case 'conversion':
      return row.conversion
    default:
      return null
  }
}
const matches = (row: MarketProduct, filter: ProductSearch) => {
  const price = cents(row.price),
    age = monthsOld(row.shopCreatedAt)
  return (
    (filter.kind === 'all' || row.kind === filter.kind) &&
    (filter.minPrice === undefined ||
      (price !== null && price >= Math.round(filter.minPrice * 100))) &&
    (filter.maxPrice === undefined ||
      (price !== null && price <= Math.round(filter.maxPrice * 100))) &&
    (filter.minShopAge === undefined ||
      (age !== null && age >= filter.minShopAge)) &&
    (filter.minSales === undefined ||
      (row.sales !== null && row.sales >= filter.minSales)) &&
    (filter.maxCompetition === undefined ||
      (row.competition !== null && row.competition <= filter.maxCompetition))
  )
}
const conflict = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002'

@Injectable()
export class MarketService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly db: Database,
    private readonly provider: MarketProvider,
    private readonly entitlement: KeywordsService,
  ) {}
  options() {
    return this.provider.options()
  }
  private tag(value: unknown) {
    return createHmac('sha256', this.config.JWT_SECRET)
      .update(JSON.stringify(value))
      .digest('hex')
      .slice(0, 24)
  }
  private paged<T extends { id: string }>(
    rows: T[],
    userId: string,
    plan: Plan,
    group: MarketEntity,
    criteria: object,
    cursor: string | undefined,
    locked: number,
  ): MarketPage<T> {
    const scope = [
      userId,
      plan,
      group,
      this.provider.source,
      criteria,
      this.provider.source === 'ETSY' ? rows.map((row) => row.id) : null,
    ]
    let offset = 0
    if (cursor) {
      const [index, signature] = cursor.split('.')
      if (signature !== this.tag([scope, index]))
        throw problem(
          422,
          'MARKET_CURSOR',
          'Restart the search after changing filters.',
        )
      offset = Number(index)
    }
    const next = String(offset + pageSize)
    return {
      rows: rows.slice(offset, offset + pageSize),
      locked,
      nextCursor:
        Number(next) < rows.length
          ? next + '.' + this.tag([scope, next])
          : null,
      source: this.provider.source,
    }
  }
  private async grant(
    userId: string,
    entries: { kind: MarketEntity; itemId: string }[],
    free: boolean,
  ) {
    const picked = [
      ...new Map(
        entries.map((entry) => [entry.kind + entry.itemId, entry]),
      ).values(),
    ]
    if (!picked.length) return
    await this.db.marketResearchGrant.createMany({
      data: picked.map((entry) => ({ ...entry, userId, unlockedFree: free })),
      skipDuplicates: true,
    })
    if (free)
      await this.db.marketResearchGrant.updateMany({
        where: { userId, unlockedFree: false, OR: picked },
        data: { unlockedFree: true },
      })
  }
  private grantProducts(userId: string, rows: MarketProduct[], free: boolean) {
    return this.grant(
      userId,
      rows.flatMap((row) => [
        { kind: 'PRODUCT', itemId: row.id },
        { kind: 'SHOP', itemId: row.shopId },
      ]),
      free,
    )
  }
  private async ensure(
    userId: string,
    kind: MarketEntity,
    itemId: string,
    plan: Plan,
  ) {
    if (!this.provider.matchesId(itemId)) throw absent()
    const grant = await this.db.marketResearchGrant.findUnique({
      where: { userId_kind_itemId: { userId, kind, itemId } },
    })
    if (!grant || (plans[plan].researchRows !== null && !grant.unlockedFree))
      throw restricted()
  }

  async products(userId: string, search: ProductSearch) {
    const { cursor, ...criteria } = search
    const [plan, sample] = await Promise.all([
      this.entitlement.plan(userId),
      this.provider.productCandidates(
        search.q,
        search.category,
        search.minShopAge !== undefined,
      ),
    ])
    const { researchRows } = plans[plan]
    const permitted = (
      researchRows === null ? sample : sample.slice(0, researchRows)
    ).filter((row) => matches(row, search))
    if (search.sort !== 'relevance')
      permitted.sort(
        (a, b) =>
          compareNumber(
            productSort(a, search.sort),
            productSort(b, search.sort),
            search.order,
          ) || a.id.localeCompare(b.id),
      )
    const page = this.paged(
      permitted,
      userId,
      plan,
      'PRODUCT',
      criteria,
      cursor,
      researchRows === null ? 0 : Math.max(0, sample.length - researchRows),
    )
    page.rows = await this.provider.decorate(page.rows)
    await this.grantProducts(userId, page.rows, plan === 'FREE')
    return page
  }
  async shops(userId: string, search: ShopSearch) {
    const { cursor, ...criteria } = search
    const [plan, sample] = await Promise.all([
      this.entitlement.plan(userId),
      this.provider.shopCandidates(search.q, search.mode),
    ])
    const { researchRows } = plans[plan]
    const permitted =
      researchRows === null ? [...sample] : sample.slice(0, researchRows)
    if (search.sort !== 'relevance')
      permitted.sort(
        (a, b) =>
          compareNumber(
            shopSort(a, search.sort),
            shopSort(b, search.sort),
            search.order,
          ) || a.id.localeCompare(b.id),
      )
    const page = this.paged(
      permitted,
      userId,
      plan,
      'SHOP',
      criteria,
      cursor,
      researchRows === null ? 0 : Math.max(0, sample.length - researchRows),
    )
    await this.grant(
      userId,
      page.rows.map((row) => ({ kind: 'SHOP', itemId: row.id })),
      plan === 'FREE',
    )
    return page
  }
  async product(userId: string, id: string): Promise<ProductDetail> {
    const plan = await this.entitlement.plan(userId)
    await this.ensure(userId, 'PRODUCT', id, plan)
    const product = await this.provider.product(id)
    const [history, related] = await Promise.all([
      this.provider.productHistory(product),
      plan === 'FREE'
        ? Promise.resolve([])
        : this.provider.related(product).catch(() => []),
    ])
    const similar = await this.provider.decorate(related)
    await this.grantProducts(userId, [product], plan === 'FREE')
    await this.grantProducts(userId, similar, false)
    return { ...product, history, similar }
  }
  async compare(userId: string, ids: string[]) {
    const plan = await this.entitlement.plan(userId)
    await Promise.all(ids.map((id) => this.ensure(userId, 'PRODUCT', id, plan)))
    const products = await Promise.all(
      ids.map((id) => this.provider.product(id)),
    )
    await this.grantProducts(userId, products, plan === 'FREE')
    return products
  }
  async shop(userId: string, id: string): Promise<MarketShopDetail> {
    const plan = await this.entitlement.plan(userId)
    await this.ensure(userId, 'SHOP', id, plan)
    const shop = await this.provider.shop(id)
    const sample = await this.provider.forShop(shop)
    const all = sample.products
    const recent = [...all].sort((a, b) =>
      compareNumber(
        a.createdAt ? Date.parse(a.createdAt) : null,
        b.createdAt ? Date.parse(b.createdAt) : null,
        'desc',
      ),
    )
    const top = [...all].sort((a, b) =>
      compareNumber(a.sales ?? a.favorites, b.sales ?? b.favorites, 'desc'),
    )
    const permitted = plan === 'FREE' ? top.slice(0, 1) : top.slice(0, 8)
    const shownRecent = plan === 'FREE' ? [] : recent.slice(0, 8)
    const decorated = await this.provider.decorate([
      ...new Map(
        [...permitted, ...shownRecent].map((row) => [row.id, row]),
      ).values(),
    ])
    const decorations = new Map(decorated.map((row) => [row.id, row]))
    await this.grantProducts(userId, decorated, plan === 'FREE')
    const categories = new Map<string, number>()
    for (const row of all)
      categories.set(
        row.categoryLabel,
        (categories.get(row.categoryLabel) ?? 0) + 1,
      )
    const currency = all.find((row) => row.price)?.price?.currency
    const prices = currency
      ? [0, 1500, 3500, 6000, 10000].map((min, i, bounds) => ({
          min,
          max: bounds[i + 1] ?? null,
          currency,
          count: all.filter(
            (row) =>
              row.price?.currency === currency &&
              row.price.minor >= min &&
              row.price.minor < (bounds[i + 1] ?? Infinity),
          ).length,
        }))
      : []
    const monthHistory = await this.provider.shopHistory(
      shop,
      all,
      plans[plan].shopPerformance,
    )
    return {
      ...shop,
      top: permitted.map((row) => decorations.get(row.id)!),
      recent: shownRecent.map((row) => decorations.get(row.id)!),
      recentLocked: plan === 'FREE' && all.length > 0,
      categories: [...categories]
        .sort((left, right) => right[1] - left[1])
        .map(([label, count]) => ({ label, count })),
      prices,
      reviewsHistory: monthHistory.map((row) => ({
        ...row,
        sales: null,
        revenue: null,
      })),
      performance: {
        allowed: plans[plan].shopPerformance,
        history: plans[plan].shopPerformance ? monthHistory : [],
      },
      sampledListings: all.length,
      isPartial: sample.partial,
    }
  }
  async performance(userId: string, id: string) {
    const plan = await this.entitlement.plan(userId)
    if (!plans[plan].shopPerformance)
      throw problem(
        403,
        'MARKET_PERFORMANCE_PLAN',
        'Shop performance history requires Pro.',
      )
    await this.ensure(userId, 'SHOP', id, plan)
    const shop = await this.provider.shop(id)
    return this.provider.shopHistory(
      shop,
      (await this.provider.forShop(shop)).products,
      true,
    )
  }
  async opportunities(
    userId: string,
    shopId: string,
  ): Promise<MarketOpportunity[]> {
    const owned = await this.db.shop.findFirst({
      where: { id: shopId, userId, status: 'ACTIVE' },
      select: { listings: { take: 50, select: { title: true, tags: true } } },
    })
    if (!owned) throw absent()
    if (!owned.listings.length) return []
    const terms = owned.listings.flatMap((row) => [row.title, ...row.tags])
    if (this.provider.source === 'DEMO')
      return demoAffinity(demoMarket().niches, terms)
    const phrases = [...new Set(terms.map(normalizeKeyword))].slice(0, 60)
    const stored = await this.db.keyword.findMany({
      where: {
        provider: 'ETSY',
        normalized: { in: phrases },
        categoryKey: { not: 'all' },
        detail: { not: Prisma.JsonNull },
      },
      select: { detail: true },
      take: 60,
    })
    const categories = new Map<string, MarketOpportunity>()
    const titles = new Map(
      (await this.provider.categories()).map((category) => [
        category.id,
        category.label,
      ]),
    )
    for (const candidate of stored) {
      const detail = candidate.detail as unknown as KeywordDetails | null
      if (!detail || !detail.history?.length || categories.has(detail.category))
        continue
      const growth = trendDelta(detail.history.map((point) => point.demand))
      categories.set(detail.category, {
        category: detail.category,
        label: titles.get(detail.category) ?? detail.keyword,
        growth: growth === null ? null : Math.round(growth * 100),
        competition: detail.competition,
        sampleSize: detail.sampleSize,
      })
    }
    return [...categories.values()].sort(
      (a, b) =>
        (b.growth ?? 0) -
        (b.competition ?? 100) -
        ((a.growth ?? 0) - (a.competition ?? 100)),
    )
  }

  async library(userId: string): Promise<MarketLibrary> {
    const [rows, watch] = await Promise.all([
      this.db.productList.findMany({
        where: { userId },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          items: {
            orderBy: { addedAt: 'desc' },
            select: { productId: true, title: true },
          },
        },
      }),
      this.db.marketWatch.findMany({
        where: { userId, kind: 'SHOP' },
        orderBy: { createdAt: 'desc' },
        select: { targetId: true, name: true },
      }),
    ])
    return {
      lists: rows.map(({ items, ...list }) => ({
        ...list,
        items: items.map((item) => ({ id: item.productId, title: item.title })),
      })),
      watch: watch.map((row) => ({ id: row.targetId, name: row.name })),
    }
  }
  async createList(userId: string, name: string) {
    try {
      return await this.db.productList.create({
        data: { userId, name },
        select: { id: true, name: true },
      })
    } catch (error) {
      if (conflict(error))
        throw problem(
          409,
          'PRODUCT_LIST_NAME',
          'A product list already uses that name.',
        )
      throw error
    }
  }
  async deleteList(userId: string, id: string) {
    if (
      !(await this.db.productList.deleteMany({ where: { userId, id } })).count
    )
      throw absent()
  }
  async save(userId: string, listId: string, productId: string) {
    await this.ensure(
      userId,
      'PRODUCT',
      productId,
      await this.entitlement.plan(userId),
    )
    if (
      !(await this.db.productList.findFirst({
        where: { id: listId, userId },
        select: { id: true },
      }))
    )
      throw absent()
    const product = await this.provider.product(productId)
    try {
      await this.db.productListItem.createMany({
        data: [{ userId, listId, productId, title: product.title }],
        skipDuplicates: true,
      })
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      )
        throw absent()
      throw error
    }
  }
  async remove(userId: string, listId: string, productId: string) {
    if (
      !(
        await this.db.productListItem.deleteMany({
          where: { userId, listId, productId },
        })
      ).count
    )
      throw absent()
  }
  async researchReference(
    userId: string,
    kind: 'SHOP' | 'PRODUCT',
    targetId: string,
  ) {
    await this.ensure(
      userId,
      kind,
      targetId,
      await this.entitlement.plan(userId),
    )
    if (kind === 'SHOP') return (await this.provider.shop(targetId)).name
    return (await this.provider.product(targetId)).title
  }
  async watch(userId: string, shopId: string) {
    const name = await this.researchReference(userId, 'SHOP', shopId)
    const key = { userId, kind: 'SHOP' as const, targetId: shopId }
    await this.db.marketWatch.upsert({
      where: { userId_kind_targetId: key },
      create: { ...key, name },
      update: { name },
    })
  }
  async unwatch(userId: string, shopId: string) {
    await this.db.marketWatch.deleteMany({
      where: { userId, kind: 'SHOP', targetId: shopId },
    })
  }
}
