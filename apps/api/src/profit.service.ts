import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { listingCostSchema, plans } from '@sellerscope/shared'
import type {
  ListingCostInput,
  ProfitReport,
  ProfitRange,
  ProfitOrder,
  ProfitProduct,
  ProfitAdReport,
} from '@sellerscope/shared'
import { Database } from './infra.js'
import { recordExport } from './export-usage.js'
import { problem } from './http.js'
import { KeywordsService } from './keywords.service.js'
import { utcDay } from './keyword-estimates.js'
import { datedRates, exchange } from './profit-fx.js'
import {
  buckets,
  csvField,
  decimalMinor,
  distribute,
  emptyBalance,
  ledgerBucket,
  moveBalance,
  profitAmounts,
} from './profit-calculation.js'
import type { Balance } from './profit-calculation.js'

const dayMs = 86_400_000
const date = (day: string) => new Date(day + 'T00:00:00.000Z')
const label = (day: Date) => day.toISOString().slice(0, 10)
const orderPage = 25
const batchSize = 250
const missing = () =>
  problem(404, 'PROFIT_SHOP_NOT_FOUND', 'Select an active shop you own.')
const header = 'listing_id,currency,unit_cost,effective_on'
const expenseAliases = {
  receipt: ['receipt', 'receipt_id', 'order'],
  transaction: ['transaction', 'transaction_id', 'order_item'],
  listing: ['listing', 'listing_id'],
}
type Key = { userId: string; shopId: string }
type SortKey = { id: string; orderedAt: Date }
type Item = {
  orderId: string
  externalId: string
  listingRef: string | null
  id: string | null
  title: string | null
  quantity: number
  amountMinor: bigint
  unitMinor: bigint | null
  costCurrency: string | null
}
type ProductTotal = {
  id: string | null
  reference: string | null
  title: string
  units: number
  missingCosts: number
  balance: Balance
}

@Injectable()
export class ProfitService {
  constructor(
    private readonly db: Database,
    private readonly plans: KeywordsService,
  ) {}

  private async shop(
    userId: string,
    shopId: string,
    db: Prisma.TransactionClient = this.db,
  ) {
    const shop = await db.shop.findFirst({
      where: { userId, id: shopId, status: 'ACTIVE' },
      select: {
        id: true,
        name: true,
        currency: true,
        provider: true,
        lastSyncedAt: true,
      },
    })
    if (!shop || (shop.provider !== 'ETSY' && shop.provider !== 'DEMO'))
      throw missing()
    return { ...shop, provider: shop.provider }
  }

  private async context(
    db: Prisma.TransactionClient,
    userId: string,
    range: ProfitRange,
  ) {
    const [shop, plan] = await Promise.all([
      this.shop(userId, range.shopId, db),
      this.plans.plan(userId, db),
    ])
    const today = utcDay()
    const { profitHistoryDays: days, exportCsv } = plans[plan]
    const earliest =
      days === null ? null : new Date(today.valueOf() - (days - 1) * dayMs)
    const from = range.from ? date(range.from) : earliest
    const to = range.to ? date(range.to) : today
    if (to > today || (from && from > to))
      throw problem(
        422,
        'PROFIT_DATES',
        'Choose a valid date range through today.',
      )
    if (earliest && from && from < earliest)
      throw problem(
        403,
        'PROFIT_HISTORY_PLAN',
        'This date range exceeds your plan history.',
        { from: 'Earliest available date is ' + label(earliest) },
      )
    const filter = {
      ...(from && { gte: from }),
      lt: new Date(to.valueOf() + dayMs),
    }
    const key = { userId, shopId: shop.id }
    const currency = range.currency ?? shop.currency
    const orderWhere: Prisma.OrderWhereInput = {
      ...key,
      currency,
      orderedAt: filter,
      OR: [
        { saleEligible: true },
        { saleEligible: null, netRevenueMinor: { not: 0n } },
      ],
    }
    const ledgerWhere = { ...key, currency, postedAt: filter }
    return {
      shop,
      key,
      currency,
      from,
      to,
      earliest,
      canExport: exportCsv,
      orderWhere,
      ledgerWhere,
    }
  }

  async listCostListings(userId: string, shopId: string, q: string) {
    await this.shop(userId, shopId)
    return this.db.listing.findMany({
      where: {
        userId,
        shopId,
        ...(q && {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { externalId: q },
          ],
        }),
      },
      select: { id: true, title: true, currency: true, externalId: true },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      take: 200,
    })
  }

  private async writeCosts(
    key: Key,
    rows: { listingId: string; input: ListingCostInput }[],
  ) {
    const writes = rows.map(({ listingId, input }) => ({
      ...key,
      listingId,
      currency: input.currency,
      unitMinor: decimalMinor(input.unitCost, input.currency),
      effectiveOn: date(input.effectiveOn),
    }))
    await this.db.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM shops WHERE id=${key.shopId}::uuid
        AND "userId"=${key.userId}::uuid AND status='ACTIVE' FOR UPDATE`
        if (!locked.length) throw missing()
        const ids = [...new Set(writes.map(({ listingId }) => listingId))]
        const found = await tx.listing.findMany({
          where: { ...key, id: { in: ids } },
          select: { id: true },
        })
        const present = new Set(found.map(({ id }) => id))
        const unknown = Object.fromEntries(
          rows.flatMap(({ listingId }, index) =>
            present.has(listingId)
              ? []
              : [
                  [
                    'row ' + (index + 2),
                    'Listing does not belong to the selected shop.',
                  ],
                ],
          ),
        )
        if (Object.keys(unknown).length)
          throw problem(
            422,
            'COST_LISTING_NOT_FOUND',
            'Select a listing from the connected shop.',
            unknown,
          )
        const records = JSON.stringify(
          writes.map(({ listingId, currency, unitMinor, effectiveOn }) => ({
            listingId,
            currency,
            unitMinor: String(unitMinor),
            effectiveOn: label(effectiveOn),
          })),
        )
        await tx.$executeRaw`
          INSERT INTO listing_costs ("userId","shopId","listingId",currency,"unitMinor","effectiveOn")
          SELECT ${key.userId}::uuid, ${key.shopId}::uuid, data."listingId", data.currency, data."unitMinor", data."effectiveOn"
          FROM jsonb_to_recordset(${records}::jsonb)
            AS data("listingId" uuid,currency char(3),"unitMinor" bigint,"effectiveOn" date)
          ON CONFLICT ("userId","shopId","listingId","effectiveOn") DO UPDATE
          SET currency=EXCLUDED.currency, "unitMinor"=EXCLUDED."unitMinor"
        `
      },
      { timeout: 20_000 },
    )
  }

  async setCost(
    userId: string,
    shopId: string,
    listingId: string,
    input: ListingCostInput,
  ) {
    await this.writeCosts({ userId, shopId }, [
      { listingId: listingId.toLowerCase(), input },
    ])
  }

  template() {
    return header + '\r\n'
  }

  async importCosts(userId: string, shopId: string, file: Buffer) {
    await this.shop(userId, shopId)
    let lines: string[]
    try {
      lines = new TextDecoder('utf-8', { fatal: true })
        .decode(file)
        .replace(/^\uFEFF/, '')
        .trimEnd()
        .split(/\r?\n/)
    } catch {
      throw problem(422, 'COST_CSV_ENCODING', 'Save the CSV file using UTF-8.')
    }
    const split = (line: string) => {
      if (
        !/^(?:"(?:[^"]|"")*"|[^",]*)(?:,(?:"(?:[^"]|"")*"|[^",]*))*$/.test(line)
      )
        return []
      return (
        line
          .match(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))/g)
          ?.map((part, index) => {
            const cell = index ? part.slice(1) : part
            return (
              cell.startsWith('"')
                ? cell.slice(1, -1).replaceAll('""', '"')
                : cell
            ).trim()
          }) ?? []
      )
    }
    if (
      lines.length < 2 ||
      lines.length > 501 ||
      split(lines[0]).join(',') !== header
    )
      throw problem(
        422,
        'COST_CSV_FORMAT',
        'Use the CSV template and include 1–500 cost rows.',
      )
    const fields: Record<string, string> = {}
    const seen = new Set<string>()
    const rows = lines.slice(1).flatMap((line, index) => {
      const [listingId, currency, unitCost, effectiveOn, ...extra] = split(line)
      const parsed = listingCostSchema.safeParse({
        currency,
        unitCost,
        effectiveOn,
      })
      const identity = listingId?.toLowerCase() + ':' + effectiveOn
      const row = 'row ' + (index + 2)
      if (
        !listingId ||
        !/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(
          listingId,
        ) ||
        extra.length ||
        !parsed.success
      ) {
        fields[row] =
          'Enter a listing ID, currency, unit cost and date (YYYY-MM-DD).'
        return []
      }
      if (seen.has(identity)) {
        fields[row] = 'The same listing and date appears more than once.'
        return []
      }
      try {
        decimalMinor(parsed.data.unitCost, parsed.data.currency)
      } catch {
        fields[row] = 'Use a valid currency and matching decimal precision.'
        return []
      }
      seen.add(identity)
      return [{ listingId: listingId.toLowerCase(), input: parsed.data }]
    })
    if (Object.keys(fields).length)
      throw problem(
        422,
        'COST_CSV_ROWS',
        'Correct the CSV rows and upload again. No costs were saved.',
        fields,
      )
    await this.writeCosts({ userId, shopId }, rows)
    return { imported: rows.length }
  }

  private async *orderBatches(
    db: Prisma.TransactionClient,
    context: Awaited<ReturnType<ProfitService['context']>>,
    start?: SortKey,
    size = batchSize,
  ) {
    let cursor = start
    for (;;) {
      const before = cursor && {
        OR: [
          { orderedAt: { lt: cursor.orderedAt } },
          { orderedAt: cursor.orderedAt, id: { gt: cursor.id } },
        ],
      }
      const orders = await db.order.findMany({
        where: { AND: [context.orderWhere, ...(before ? [before] : [])] },
        select: {
          id: true,
          externalId: true,
          orderedAt: true,
          netRevenueMinor: true,
        },
        orderBy: [{ orderedAt: 'desc' }, { id: 'asc' }],
        take: size,
      })
      if (!orders.length) return
      const ids = orders.map(({ id }) => Prisma.sql`${id}::uuid`)
      const items = await db.$queryRaw<Item[]>`
        SELECT i."orderId",i."externalId",i."listingRef",i.quantity,i."amountMinor",l.id,l.title,c."unitMinor",c.currency AS "costCurrency"
        FROM order_items i
        JOIN orders o ON o.id=i."orderId" AND o."userId"=i."userId"
        LEFT JOIN listings l ON l."userId"=o."userId" AND l."shopId"=o."shopId" AND l."externalId"=i."listingRef"
        LEFT JOIN LATERAL (
          SELECT cost."unitMinor",cost.currency FROM listing_costs cost
          WHERE cost."userId"=l."userId" AND cost."shopId"=l."shopId" AND cost."listingId"=l.id
            AND cost."effectiveOn"<=o."orderedAt"::date
          ORDER BY cost."effectiveOn" DESC LIMIT 1
        ) c ON true
        WHERE i."userId"=${context.key.userId}::uuid AND i."orderId" IN (${Prisma.join(ids)})
        ORDER BY i."externalId",i.id
      `
      const itemsByOrder = new Map<string, Item[]>()
      for (const item of items) {
        const group = itemsByOrder.get(item.orderId)
        if (group) group.push(item)
        else itemsByOrder.set(item.orderId, [item])
      }
      const ledger = await db.shopLedgerEntry.findMany({
        where: {
          ...context.ledgerWhere,
          OR: [
            {
              referenceType: { in: expenseAliases.receipt },
              referenceId: { in: orders.map(({ externalId }) => externalId) },
            },
            {
              referenceType: { in: expenseAliases.transaction },
              referenceId: { in: items.map(({ externalId }) => externalId) },
            },
          ],
        },
        select: {
          kind: true,
          referenceId: true,
          referenceType: true,
          amountMinor: true,
        },
      })
      const fees = new Map<string, Balance>()
      for (const entry of ledger) {
        const kind = ledgerBucket(entry.kind)
        if (!kind) continue
        const ref =
          (expenseAliases.receipt.includes(entry.referenceType ?? '')
            ? 'r:'
            : 't:') + entry.referenceId
        const values = fees.get(ref) ?? emptyBalance()
        values[kind] -= entry.amountMinor
        fees.set(ref, values)
      }
      const pods = await db.podCharge.findMany({
        where: { ...context.key, orderId: { in: orders.map(({ id }) => id) } },
        select: {
          orderId: true,
          currency: true,
          units: true,
          cogsMinor: true,
          shippingMinor: true,
        },
      })
      const byOrder = new Map<string, typeof pods>()
      for (const charge of pods) {
        const existing = byOrder.get(charge.orderId)
        if (existing) existing.push(charge)
        else byOrder.set(charge.orderId, [charge])
      }
      const currencies = [
        ...new Set(
          [
            ...items.flatMap((item) =>
              item.costCurrency ? [item.costCurrency] : [],
            ),
            ...pods.map((row) => row.currency),
          ].filter((currency) => currency !== context.currency),
        ),
      ]
      const rates = currencies.length
        ? await datedRates(
            db,
            orders[orders.length - 1].orderedAt,
            orders[0].orderedAt,
            [context.currency, ...currencies],
          )
        : []
      for (const order of orders) {
        const balance = {
          ...(fees.get('r:' + order.externalId) ?? emptyBalance()),
          revenue: order.netRevenueMinor,
        }
        const group = itemsByOrder.get(order.id) ?? []
        const units = group.reduce((sum, item) => sum + item.quantity, 0)
        const pod = byOrder.get(order.id) ?? []
        let podUnits = 0
        let podCogs = 0n
        let podShipping = 0n
        let podRatesComplete = true
        for (const charge of pod) {
          podUnits += charge.units
          const cogs = exchange(
            charge.cogsMinor,
            charge.currency,
            context.currency,
            order.orderedAt,
            rates,
          )
          const shipping = exchange(
            charge.shippingMinor,
            charge.currency,
            context.currency,
            order.orderedAt,
            rates,
          )
          podRatesComplete =
            podRatesComplete && cogs !== null && shipping !== null
          podCogs += cogs ?? 0n
          podShipping += shipping ?? 0n
        }
        const fullyFulfilled =
          pod.length > 0 && units === podUnits && podRatesComplete
        balance.shipping += podShipping
        if (pod.length) balance.cogs = podCogs
        const parts = group.map(() => emptyBalance())
        const weights = group.map((item) =>
          item.amountMinor > 0n ? item.amountMinor : 0n,
        )
        for (const name of ['revenue', ...buckets] as const)
          distribute(balance[name], weights).forEach((part, index) => {
            parts[index][name] = part
          })
        const fulfillmentParts = fullyFulfilled
          ? distribute(podCogs, weights)
          : []
        let missingCosts = order.netRevenueMinor !== 0n && !group.length ? 1 : 0
        const products = group.map((item, index) => {
          const part = parts[index]
          const directed = fees.get('t:' + item.externalId)
          if (directed) {
            moveBalance(part, directed)
            moveBalance(balance, directed)
          }
          const lineCost = pod.length
            ? (fulfillmentParts[index] ?? null)
            : item.unitMinor !== null && item.costCurrency
              ? exchange(
                  item.unitMinor * BigInt(item.quantity),
                  item.costCurrency,
                  context.currency,
                  order.orderedAt,
                  rates,
                )
              : null
          const missing = lineCost === null
          if (missing) missingCosts += 1
          else {
            part.cogs = lineCost
            if (!pod.length) balance.cogs += lineCost
          }
          return {
            id: item.id,
            reference: item.listingRef,
            title: item.title ?? 'Unlinked listing',
            units: item.quantity,
            missingCosts: missing ? 1 : 0,
            balance: part,
          }
        })
        yield {
          order,
          balance,
          products,
          missingCosts,
          units,
          podShipping,
        }
      }
      if (orders.length < size) return
      cursor = orders[orders.length - 1]
    }
  }

  private projectOrder(item: {
    order: { id: string; externalId: string; orderedAt: Date }
    balance: Balance
    units: number
    missingCosts: number
  }): ProfitOrder {
    return {
      id: item.order.id,
      reference: item.order.externalId,
      orderedOn: label(item.order.orderedAt),
      units: item.units,
      missingCosts: item.missingCosts,
      ...profitAmounts(item.balance, item.missingCosts === 0),
    }
  }

  async report(userId: string, range: ProfitRange): Promise<ProfitReport> {
    return this.db.$transaction(
      async (db) => {
        const scope = await this.context(db, userId, range)
        const [currencies, ledger, listingLedger] = await Promise.all([
          db.order.groupBy({ by: ['currency'], where: scope.key }),
          db.shopLedgerEntry.groupBy({
            by: ['kind'],
            where: scope.ledgerWhere,
            _sum: { amountMinor: true },
            _count: true,
          }),
          db.shopLedgerEntry.groupBy({
            by: ['kind', 'referenceId'],
            where: {
              ...scope.ledgerWhere,
              referenceType: { in: expenseAliases.listing },
            },
            _sum: { amountMinor: true },
          }),
        ])
        const balance = emptyBalance()
        const attributed = emptyBalance()
        let fulfillmentShipping = 0n
        let orderCount = 0,
          missingCosts = 0,
          unclassified = 0
        const orders: ProfitOrder[] = []
        const products = new Map<string, ProductTotal>()
        const addProduct = (row: ProductTotal) => {
          const key = row.reference ?? ''
          const old = products.get(key)
          if (!old) products.set(key, row)
          else {
            old.units += row.units
            old.missingCosts += row.missingCosts
            moveBalance(old.balance, row.balance)
          }
        }
        for await (const row of this.orderBatches(db, scope)) {
          orderCount++
          fulfillmentShipping += row.podShipping
          missingCosts += row.missingCosts
          moveBalance(attributed, row.balance)
          for (const product of row.products) addProduct(product)
          if (orders.length < orderPage) orders.push(this.projectOrder(row))
        }
        const listingRefs = [
          ...new Set(
            listingLedger.flatMap((entry) =>
              entry.referenceId ? [entry.referenceId] : [],
            ),
          ),
        ]
        const listings = listingRefs.length
          ? await db.listing.findMany({
              where: { ...scope.key, externalId: { in: listingRefs } },
              select: { id: true, title: true, externalId: true },
            })
          : []
        const listingNames = new Map(
          listings.map((row) => [row.externalId, row]),
        )
        for (const entry of listingLedger) {
          const bucket = ledgerBucket(entry.kind)
          if (!bucket || !entry.referenceId) continue
          const expense = emptyBalance()
          expense[bucket] -= entry._sum.amountMinor ?? 0n
          const listing = listingNames.get(entry.referenceId)
          addProduct({
            id: listing?.id ?? null,
            title: listing?.title ?? 'Unlinked listing',
            reference: entry.referenceId,
            units: 0,
            missingCosts: 0,
            balance: expense,
          })
        }
        balance.revenue = attributed.revenue
        balance.cogs = attributed.cogs
        for (const entry of ledger) {
          const bucket = ledgerBucket(entry.kind)
          if (bucket) balance[bucket] -= entry._sum.amountMinor ?? 0n
          else unclassified += entry._count
        }
        balance.shipping += fulfillmentShipping
        const productRows: ProfitProduct[] = [...products.values()].map(
          ({ balance, missingCosts, ...product }) => ({
            ...product,
            missingCosts,
            ...profitAmounts(balance, missingCosts === 0),
          }),
        )
        productRows.sort((a, b) => {
          const left = BigInt(a.knownBalance),
            right = BigInt(b.knownBalance)
          return left === right
            ? a.title.localeCompare(b.title)
            : left > right
              ? -1
              : 1
        })
        return {
          shop: {
            id: scope.shop.id,
            name: scope.shop.name,
            provider: scope.shop.provider,
            lastSyncedAt: scope.shop.lastSyncedAt?.toISOString() ?? null,
          },
          from: scope.from ? label(scope.from) : null,
          to: label(scope.to),
          earliest: scope.earliest ? label(scope.earliest) : null,
          currency: scope.currency,
          currencies: [
            ...new Set([
              scope.shop.currency,
              scope.currency,
              ...currencies.map((row) => row.currency),
            ]),
          ].sort(),
          canExport: scope.canExport,
          totals: profitAmounts(balance, missingCosts === 0),
          orderCount,
          averageOrderValue: orderCount
            ? String(balance.revenue / BigInt(orderCount))
            : null,
          missingCosts,
          unclassified,
          unallocated: {
            fees: String(balance.fees - attributed.fees),
            ads: String(balance.ads - attributed.ads),
            shipping: String(balance.shipping - attributed.shipping),
          },
          products: productRows,
          orders,
          nextOrderCursor:
            orderCount > orders.length ? (orders.at(-1)?.id ?? null) : null,
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 25_000,
      },
    )
  }

  async orderHistory(userId: string, range: ProfitRange, cursor: string) {
    const scope = await this.context(this.db, userId, range)
    const previous = await this.db.order.findFirst({
      where: { ...scope.orderWhere, id: cursor },
      select: { id: true, orderedAt: true },
    })
    if (!previous)
      throw problem(422, 'PROFIT_CURSOR', 'Reload the first page of orders.')
    const orders: ProfitOrder[] = []
    for await (const row of this.orderBatches(
      this.db,
      scope,
      previous,
      orderPage + 1,
    )) {
      orders.push(this.projectOrder(row))
      if (orders.length > orderPage) break
    }
    return {
      orders: orders.slice(0, orderPage),
      nextOrderCursor:
        orders.length > orderPage ? orders[orderPage - 1].id : null,
    }
  }

  async ads(userId: string, range: ProfitRange): Promise<ProfitAdReport> {
    const value = await this.report(userId, range)
    return {
      currency: value.currency,
      spend: value.totals.ads,
      attributedRevenue: null,
      roas: null,
      products: value.products
        .filter((row) => row.ads !== '0')
        .map(({ id, title, ads }) => ({ id, title, spend: ads })),
    }
  }

  async csv(userId: string, range: ProfitRange) {
    const scope = await this.context(this.db, userId, range)
    if (!scope.canExport)
      throw problem(
        403,
        'PROFIT_EXPORT_PLAN',
        'Order CSV export is available on Growth and Pro.',
      )
    await recordExport(this.db, userId)
    return this.csvRows(scope)
  }

  private async *csvRows(scope: Awaited<ReturnType<ProfitService['context']>>) {
    yield 'order_reference,ordered_on,currency,revenue_minor,fees_minor,ads_minor,shipping_minor,cogs_minor,profit_minor,missing_cost_rows\r\n'
    for await (const row of this.orderBatches(this.db, scope)) {
      const item = this.projectOrder(row)
      yield (
        [
          item.reference,
          item.orderedOn,
          scope.currency,
          item.revenue,
          item.fees,
          item.ads,
          item.shipping,
          item.cogs,
          item.profit ?? '',
          String(item.missingCosts),
        ]
          .map(csvField)
          .join(',') + '\r\n'
      )
    }
  }
}
