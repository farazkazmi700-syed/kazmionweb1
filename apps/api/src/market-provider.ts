import { createHash } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { normalizeKeyword } from '@sellerscope/shared'
import type {
  MarketMoney,
  MarketMonth,
  MarketProduct,
  MarketShopSummary,
  MarketSource,
  OptimizerDraft,
} from '@sellerscope/shared'
import { z } from 'zod'
import { EtsyClient, EtsyNotFound, EtsyRetry } from './etsy.js'
import { problem } from './http.js'
import { Cache, Database } from './infra.js'
import { KeywordProvider } from './keyword-provider.js'
import { monthKeys, utcDay } from './keyword-estimates.js'
import {
  demoMarket,
  demoMarketCategories,
  demoMarketSize,
  demoProductHistory,
  demoShopHistory,
  demoShopProducts,
} from './market-demo.js'

const providerId = z.number().int().positive().transform(String)
const code = z.string().regex(/^[A-Z]{3}$/)
const stamp = z.number().int().positive().max(4_102_444_800)
const dated = (value: number | null | undefined) =>
  value ? new Date(value * 1000).toISOString() : null
const liveId = (value: string) => 'etsy-' + value
const livePage = <T>(record: z.ZodType<T>, data: unknown) =>
  z
    .object({
      count: z.number().int().nonnegative(),
      results: z.array(record).max(100),
    })
    .parse(data)
const sourceFile = 'public-market-v1'
const findMissing = () =>
  problem(404, 'MARKET_ITEM_NOT_FOUND', 'This marketplace item is unavailable.')
const priceSchema = z.object({
  amount: z.number().int().nonnegative(),
  divisor: z.number().int().positive(),
  currency_code: code,
})
const publicShop = z.object({
  shop_id: providerId,
  shop_name: z.string().max(255),
  created_timestamp: stamp.nullish(),
  create_date: stamp.nullish(),
  shop_location_country_iso: z.string().max(12).nullish(),
  shipping_from_country_iso: z.string().max(12).nullish(),
  num_favorers: z.number().int().nonnegative().nullish(),
  review_count: z.number().int().nonnegative().nullish(),
  review_average: z.number().min(0).max(5).nullish(),
  listing_active_count: z.number().int().nonnegative().nullish(),
  transaction_sold_count: z.number().int().nonnegative().nullish(),
  url: z.string().nullish(),
})
const publicListing = z.object({
  listing_id: providerId,
  shop_id: providerId,
  title: z.string().max(600),
  description: z.string().nullish(),
  taxonomy_id: z.number().int().nonnegative().nullish(),
  listing_type: z.string().nullish(),
  price: priceSchema.nullish(),
  converted_price: priceSchema.nullish(),
  tags: z.array(z.string().max(120)).max(50).nullish(),
  num_favorers: z.number().int().nonnegative().nullish(),
  created_timestamp: stamp.nullish(),
  creation_timestamp: stamp.nullish(),
  original_creation_timestamp: stamp.nullish(),
  url: z.string().nullish(),
  shop: publicShop.nullish(),
  images: z
    .array(
      z.object({
        url_170x135: z.string().nullish(),
        url_75x75: z.string().nullish(),
        rank: z.number().nullish(),
      }),
    )
    .max(40)
    .nullish(),
})
const publicReview = z.object({
  listing_id: providerId,
  created_timestamp: stamp.nullish(),
  create_timestamp: stamp.nullish(),
})
function marketUrl(raw: string | null | undefined, images = false) {
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    const allowed = images
      ? url.hostname.endsWith('.etsystatic.com')
      : ['etsy.com', 'www.etsy.com'].includes(url.hostname)
    return allowed ? url.origin + url.pathname : null
  } catch {
    return null
  }
}
function money(
  value: z.output<typeof priceSchema> | undefined | null,
): MarketMoney | null {
  if (!value) return null
  const digits =
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency: value.currency_code,
    }).resolvedOptions().maximumFractionDigits ?? 2
  const minor = Math.round((value.amount / value.divisor) * 10 ** digits)
  return Number.isSafeInteger(minor)
    ? { minor, currency: value.currency_code }
    : null
}
export const textMatch = (text: string, query: string) =>
  query.split(' ').every((word) => text.includes(word))

@Injectable()
export class MarketProvider {
  constructor(
    private readonly client: EtsyClient,
    private readonly keywords: KeywordProvider,
    private readonly cache: Cache,
    private readonly db: Database,
  ) {}

  get source(): MarketSource {
    return this.client.available ? 'ETSY' : 'DEMO'
  }
  async options() {
    return {
      source: this.source,
      categories: await this.categories(),
      demo: this.source === 'DEMO' ? demoMarketSize : null,
    }
  }
  categories() {
    return this.source === 'DEMO'
      ? Promise.resolve(demoMarketCategories)
      : this.keywords.options()
  }
  validateCategory(category: string) {
    if (category === 'all') return
    if (
      this.source === 'DEMO'
        ? !demoMarketCategories.some((item) => item.id === category)
        : !/^\d+$/.test(category)
    )
      throw problem(
        422,
        'MARKET_CATEGORY',
        'Choose a category for the current data source.',
      )
  }
  matchesId(id: string) {
    return id.startsWith(this.source === 'DEMO' ? 'demo-' : 'etsy-')
  }
  private mappedShop(
    value: z.output<typeof publicShop>,
    niches: string[] = [],
  ): MarketShopSummary {
    return {
      id: liveId(value.shop_id),
      name: value.shop_name,
      source: 'ETSY',
      location:
        value.shop_location_country_iso ??
        value.shipping_from_country_iso ??
        null,
      createdAt: dated(value.created_timestamp ?? value.create_date),
      favorites: value.num_favorers ?? null,
      reviews: value.review_count ?? null,
      rating: value.review_average ?? null,
      activeListings: value.listing_active_count ?? null,
      sales: value.transaction_sold_count ?? null,
      revenue: null,
      niches,
      url: marketUrl(value.url),
    }
  }
  private mappedProduct(
    value: z.output<typeof publicListing>,
    labels: Map<string, string>,
    shop?: MarketShopSummary,
  ): MarketProduct {
    const category = value.taxonomy_id
      ? String(value.taxonomy_id)
      : 'uncategorized'
    const image = [...(value.images ?? [])]
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((record) => marketUrl(record.url_170x135 ?? record.url_75x75, true))
      .find(Boolean)
    return {
      id: liveId(value.listing_id),
      title: value.title,
      shopId: liveId(value.shop_id),
      shopName:
        shop?.name ?? value.shop?.shop_name ?? 'Etsy shop ' + value.shop_id,
      source: 'ETSY',
      category,
      categoryLabel: labels.get(category) ?? 'Category ' + category,
      kind:
        value.listing_type === 'download'
          ? 'digital'
          : ['physical', 'both'].includes(value.listing_type ?? '')
            ? 'physical'
            : null,
      price: money(value.converted_price ?? value.price),
      image: image ? { url: image } : null,
      tags: value.tags ?? [],
      createdAt: dated(
        value.original_creation_timestamp ??
          value.created_timestamp ??
          value.creation_timestamp,
      ),
      sales: null,
      revenue: null,
      favorites: value.num_favorers ?? null,
      reviews: null,
      demand: null,
      visibility: null,
      competition: null,
      conversion: null,
      bestseller: null,
      shopCreatedAt:
        shop?.createdAt ??
        dated(value.shop?.created_timestamp ?? value.shop?.create_date),
      url: marketUrl(value.url),
    }
  }
  private async labels() {
    return new Map(
      (await this.categories()).map((data) => [data.id, data.label]),
    )
  }

  private async cached<T>(key: unknown, fetch: () => Promise<T>) {
    const digest =
      'market:etsy:' +
      createHash('sha256').update(JSON.stringify(key)).digest('hex')
    const value = await this.cache.get(digest).catch(() => null)
    if (value) return JSON.parse(value) as T
    try {
      const next = await fetch()
      await this.cache
        .set(digest, JSON.stringify(next), 'EX', 900)
        .catch(() => undefined)
      return next
    } catch (error) {
      if (error instanceof EtsyNotFound) throw findMissing()
      if (error instanceof EtsyRetry)
        throw Object.assign(
          problem(
            429,
            'ETSY_RATE',
            'Etsy rate limited this search. Try again shortly.',
          ),
          { retryAfter: Math.ceil(error.delayMs / 1000) },
        )
      throw problem(
        503,
        'MARKET_PROVIDER',
        'Etsy marketplace data is temporarily unavailable.',
      )
    }
  }
  private request(path: string, params?: URLSearchParams) {
    return this.client.read(path, undefined, params)
  }
  private async images(rows: MarketProduct[], labels?: Map<string, string>) {
    if (this.source === 'DEMO' || !rows.length) return rows
    const ids = rows.map((row) => row.id.slice(5))
    const details = await this.cached(
      ['batch', ids],
      async () =>
        livePage(
          publicListing,
          await this.request(
            '/listings/batch',
            new URLSearchParams({
              listing_ids: ids.join(','),
              includes: 'Images,Shop',
              currency: 'USD',
            }),
          ),
        ).results,
    )
    const mapped = new Map(
      details.map((item) => [
        liveId(item.listing_id),
        this.mappedProduct(item, labels ?? new Map()),
      ]),
    )
    return rows.map((row) => {
      const extra = mapped.get(row.id)
      return extra && extra.shopId === row.shopId
        ? {
            ...row,
            shopName: extra.shopName,
            shopCreatedAt: extra.shopCreatedAt,
            image: extra.image ?? row.image,
          }
        : row
    })
  }
  async decorate(rows: MarketProduct[]) {
    return await this.images(rows).catch(() => rows)
  }
  async productCandidates(
    query: string,
    category: string,
    needShopAge: boolean,
  ) {
    this.validateCategory(category)
    if (this.source === 'DEMO')
      return demoMarket().products.filter(
        (row) =>
          (category === 'all' || row.category === category) &&
          (!query ||
            textMatch(
              normalizeKeyword(
                row.title + ' ' + row.tags.join(' ') + ' ' + row.shopName,
              ),
              query,
            )),
      )
    const result = await this.cached(
      ['products', query, category],
      async () => {
        const params = new URLSearchParams({
          limit: '100',
          currency: 'USD',
          is_safe: 'true',
        })
        if (query) params.set('keywords', query)
        if (category !== 'all') params.set('taxonomy_id', category)
        const page = livePage(
          publicListing,
          await this.request('/listings/active', params),
        )
        const labels = await this.labels()
        return page.results.map((row) => this.mappedProduct(row, labels))
      },
    )
    if (!needShopAge) return result
    const groups = Array.from(
      { length: Math.ceil(result.length / 25) },
      (_, i) => result.slice(i * 25, i * 25 + 25),
    )
    const decorated: MarketProduct[] = []
    for (const group of groups) decorated.push(...(await this.decorate(group)))
    return decorated
  }

  async shopCandidates(query: string, mode: 'niche' | 'name') {
    if (this.source === 'DEMO')
      return demoMarket().shops.filter(
        (row) =>
          !query ||
          textMatch(
            normalizeKeyword(
              mode === 'niche' ? row.niches.join(' ') : row.name,
            ),
            query,
          ),
      )
    if (mode === 'name' && query)
      return this.cached(['shops', query], async () => {
        const data = await this.request(
          '/shops',
          new URLSearchParams({ limit: '100', shop_name: query }),
        )
        return livePage(publicShop, data).results.map((row) =>
          this.mappedShop(row),
        )
      })
    const products = await this.productCandidates(query, 'all', false)
    const byShop = new Map<string, MarketProduct>()
    for (const row of products)
      if (!byShop.has(row.shopId)) byShop.set(row.shopId, row)
    const candidates = await this.decorate([...byShop.values()].slice(0, 25))
    return candidates.map((row): MarketShopSummary => ({
      id: row.shopId,
      name: row.shopName,
      source: 'ETSY',
      location: null,
      createdAt: row.shopCreatedAt,
      favorites: null,
      reviews: null,
      rating: null,
      activeListings: null,
      sales: null,
      revenue: null,
      niches: [...new Set([row.categoryLabel, ...row.tags])].slice(0, 7),
      url: null,
    }))
  }
  async shop(id: string) {
    if (!this.matchesId(id)) throw findMissing()
    if (this.source === 'DEMO') {
      const value = demoMarket().shops[Number(id.slice(5)) - 1]
      if (!value) throw findMissing()
      return value
    }
    return await this.cached(['shop', id], async () => {
      const row = publicShop.parse(await this.request('/shops/' + id.slice(5)))
      if (liveId(row.shop_id) !== id) throw new EtsyNotFound()
      return this.mappedShop(row)
    })
  }
  async product(id: string) {
    if (!this.matchesId(id)) throw findMissing()
    if (this.source === 'DEMO') {
      const value = demoMarket().products[Number(id.slice(5)) - 1]
      if (!value) throw findMissing()
      return value
    }
    return this.mappedProduct(await this.publicProduct(id), await this.labels())
  }

  private async publicProduct(id: string) {
    return this.cached(['product-record', id], async () => {
      const row = publicListing.parse(
        await this.request(
          '/listings/' + id.slice(5),
          new URLSearchParams({ includes: 'Images,Shop' }),
        ),
      )
      if (liveId(row.listing_id) !== id) throw new EtsyNotFound()
      return row
    })
  }

  async optimizationDraft(id: string): Promise<OptimizerDraft> {
    if (!this.matchesId(id)) throw findMissing()
    if (this.source === 'DEMO') {
      const { title, tags } = await this.product(id)
      return {
        title,
        tags,
        description:
          title + '. Review the listing photos for colors and details.',
        imageCount: 2,
      }
    }
    const row = await this.publicProduct(id)
    return {
      title: row.title,
      tags: row.tags ?? [],
      description: row.description?.slice(0, 14000) ?? null,
      imageCount: row.images?.length ?? null,
    }
  }
  async related(product: MarketProduct) {
    if (this.source === 'DEMO') {
      const matches = demoMarket().products.filter(
        (row) =>
          row.id !== product.id &&
          row.category === product.category &&
          row.shopId !== product.shopId,
      )
      return matches.slice(0, 6)
    }
    return (
      await this.productCandidates(
        product.tags[0] ?? '',
        /^\d+$/.test(product.category) ? product.category : 'all',
        false,
      )
    )
      .filter((row) => row.id !== product.id)
      .slice(0, 6)
  }
  async forShop(shop: MarketShopSummary) {
    if (this.source === 'DEMO')
      return { products: demoShopProducts(shop), partial: false }
    return await this.cached(['shop-products', shop.id], async () => {
      const data = livePage(
        publicListing,
        await this.request(
          '/shops/' + shop.id.slice(5) + '/listings/active',
          new URLSearchParams({
            limit: '100',
            sort_on: 'created',
            sort_order: 'desc',
          }),
        ),
      )
      const labels = await this.labels()
      const products = data.results
        .filter((row) => liveId(row.shop_id) === shop.id)
        .map((row) => this.mappedProduct(row, labels, shop))
      return { products, partial: data.count > products.length }
    })
  }
  private async publicReviews(shopId: string, listingId?: string) {
    const oldest = monthKeys(new Date())[0] + '-01'
    const data = await this.cached(
      ['reviews', shopId, oldest],
      async () =>
        livePage(
          publicReview,
          await this.request(
            '/shops/' + shopId.slice(5) + '/reviews',
            new URLSearchParams({
              limit: '100',
              min_created: String(Date.parse(oldest) / 1000),
            }),
          ),
        ).results,
    )
    const counts = new Map<string, number>()
    for (const row of data) {
      if (listingId && liveId(row.listing_id) !== listingId) continue
      const month = dated(row.created_timestamp ?? row.create_timestamp)?.slice(
        0,
        7,
      )
      if (month) counts.set(month, (counts.get(month) ?? 0) + 1)
    }
    return counts
  }
  async productHistory(product: MarketProduct) {
    if (this.source === 'DEMO') return demoProductHistory(product)
    const today = new Date()
    const months = [
      ...monthKeys(today).slice(1),
      today.toISOString().slice(0, 7),
    ]
    const [prices, reviews] = await Promise.all([
      this.observedPrices(product, months[0] + '-01'),
      this.publicReviews(product.shopId, product.id).catch(
        () => new Map<string, number>(),
      ),
    ])
    return months.map((month) => ({
      month,
      price: prices.get(month) ?? null,
      reviews: reviews.get(month) ?? null,
      sales: null,
      revenue: null,
    }))
  }
  private async observedPrices(product: MarketProduct, from: string) {
    const history = new Map<string, MarketMoney>()
    if (!product.price) return history
    const now = new Date()
    const marketShop = await this.db.marketShop.upsert({
      where: {
        provider_externalId: {
          provider: 'ETSY',
          externalId: product.shopId.slice(5),
        },
      },
      update: { name: product.shopName, observedAt: now },
      create: {
        provider: 'ETSY',
        externalId: product.shopId.slice(5),
        name: product.shopName,
        observedAt: now,
      },
    })
    const key = { marketShopId: marketShop.id, externalId: product.id.slice(5) }
    const fields = {
      title: product.title,
      tags: product.tags,
      priceMinor: BigInt(product.price.minor),
      currency: product.price.currency,
      observedAt: now,
    }
    const stored = await this.db.marketListing.upsert({
      where: { marketShopId_externalId: key },
      create: { ...key, ...fields },
      update: fields,
    })
    await this.db.listingSnapshot.createMany({
      data: [
        {
          listingId: stored.id,
          observedAt: utcDay(),
          modelVersion: sourceFile,
          evidence: product.price as Prisma.InputJsonValue,
          estimates: Prisma.JsonNull,
        },
      ],
      skipDuplicates: true,
    })
    const snapshots = await this.db.listingSnapshot.findMany({
      where: {
        listingId: stored.id,
        modelVersion: sourceFile,
        observedAt: { gte: new Date(from) },
      },
      orderBy: { observedAt: 'asc' },
      select: { observedAt: true, evidence: true },
    })
    for (const record of snapshots) {
      const value = z
        .object({ minor: z.number().int(), currency: code })
        .safeParse(record.evidence)
      if (value.success)
        history.set(record.observedAt.toISOString().slice(0, 7), value.data)
    }
    return history
  }
  async shopHistory(
    shop: MarketShopSummary,
    products: MarketProduct[],
    performance: boolean,
  ): Promise<MarketMonth[]> {
    if (this.source === 'DEMO') {
      const series = demoShopHistory(products)
      return performance
        ? series
        : series.map((row) => ({ ...row, sales: null, revenue: null }))
    }
    const counts = await this.publicReviews(shop.id).catch(
      () => new Map<string, number>(),
    )
    return monthKeys(new Date()).map((month) => ({
      month,
      price: null,
      reviews: counts.get(month) ?? null,
      sales: null,
      revenue: null,
    }))
  }
}
