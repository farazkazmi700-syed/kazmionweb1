import 'reflect-metadata'
import { DelayedError, Worker } from 'bullmq'
import { Prisma } from '@prisma/client'
import type { Shop } from '@prisma/client'
import { z } from 'zod'
import { KeywordProvider } from './keyword-provider.js'
import { MarketProvider } from './market-provider.js'
import { MarketService } from './market.service.js'
import { WatchService } from './watch.service.js'
import { KeywordsService } from './keywords.service.js'
import { readConfig } from './config.js'
import { Cache, Database, Mailer } from './infra.js'
import {
  currency,
  EtsyAuthorization,
  EtsyClient,
  etsyId,
  EtsyRetry,
  profileSchema,
  timestamp,
} from './etsy.js'
import {
  queueName,
  redisConnection,
  ShopQueue,
  syncPayload,
  syncSteps,
} from './shop-queue.js'
import type { SyncPayload } from './shop-queue.js'

const pageSize = 50
const hour = 3_600_000
const month = 30 * 24 * hour
const listingStates = [
  'active',
  'inactive',
  'sold_out',
  'draft',
  'expired',
] as const
const epoch = (date: Date) => Math.floor(date.getTime() / 1000)
const identifier = (shop: Shop) => ({ userId: shop.userId, shopId: shop.id })
const guardedShop = (job: SyncPayload) => ({
  id: job.shopId,
  userId: job.userId,
  syncVersion: job.syncVersion,
  status: 'ACTIVE' as const,
})
const moneySchema = z
  .object({
    amount: z.number().int(),
    divisor: z.number().int().positive(),
    currency_code: currency,
  })
  .transform(({ amount, divisor, currency_code }) => {
    const digits =
      new Intl.NumberFormat('en', {
        style: 'currency',
        currency: currency_code,
      }).resolvedOptions().maximumFractionDigits ?? 2
    const scaled = BigInt(amount) * 10n ** BigInt(digits)
    if (scaled % BigInt(divisor))
      throw new Error('Unsupported Etsy money precision')
    return { minor: scaled / BigInt(divisor), code: currency_code }
  })
const listingSchema = z.object({
  listing_id: etsyId,
  shop_id: etsyId,
  title: z.string().max(500),
  tags: z.array(z.string()).nullish(),
  description: z.string().nullish(),
  images: z.array(z.unknown()).max(50).nullish(),
  price: moneySchema,
})
const transactionSchema = z.object({
  transaction_id: etsyId,
  listing_id: etsyId.nullish(),
  quantity: z.number().int().positive(),
  price: moneySchema,
})
const receiptSchema = z.object({
  receipt_id: etsyId,
  created_timestamp: timestamp,
  grandtotal: moneySchema,
  is_paid: z.boolean(),
  status: z.string().optional(),
  transactions: z.array(transactionSchema).nullish(),
  refunds: z
    .array(z.object({ amount: moneySchema, status: z.string() }))
    .nullish(),
})
const ledgerSchema = z.object({
  entry_id: etsyId,
  ledger_type: z.string().max(100),
  amount: z.number().int(),
  currency,
  reference_type: z.string().max(100).nullish(),
  reference_id: z.string().max(100).nullish(),
  created_timestamp: timestamp,
})
const reviewSchema = z.object({
  shop_id: etsyId,
  listing_id: etsyId,
  rating: z.number().int().min(1).max(5),
  created_timestamp: timestamp,
})
const page = <T>(schema: z.ZodType<T>, value: unknown) =>
  z
    .object({
      count: z.number().int().nonnegative(),
      results: z.array(schema).max(pageSize),
    })
    .parse(value)
type Transaction = Prisma.TransactionClient
type Change = (tx: Transaction, shop: Shop) => Promise<void>
type Page = { changes: Change; more?: boolean; nextWindow?: number }

const listingChange =
  (row: z.infer<typeof listingSchema>, at: Date): Change =>
  async (tx, shop) => {
    if (row.shop_id !== shop.externalId)
      throw new Error('Unexpected Etsy listing shop')
    const key = { ...identifier(shop), externalId: row.listing_id }
    const fields = {
      title: row.title,
      tags: row.tags ?? [],
      description: row.description?.slice(0, 14000),
      imageCount: row.images?.length,
      priceMinor: row.price.minor,
      currency: row.price.code,
      syncedAt: at,
    }
    await tx.listing.upsert({
      where: { userId_shopId_externalId: key },
      create: { ...key, ...fields },
      update: fields,
    })
  }
const receiptChange =
  (row: z.infer<typeof receiptSchema>): Change =>
  async (tx, shop) => {
    const key = { ...identifier(shop), externalId: row.receipt_id }
    const eligible = row.is_paid && !/cancel/i.test(row.status ?? '')
    let revenue = eligible ? row.grandtotal.minor : 0n
    for (const refund of row.refunds ?? []) {
      if (
        eligible &&
        /^(?:succeeded|success|complete|completed)$/i.test(refund.status)
      ) {
        if (refund.amount.code !== row.grandtotal.code)
          throw new Error('Unexpected Etsy refund currency')
        revenue -= refund.amount.minor
      }
    }
    const fields = {
      orderedAt: row.created_timestamp,
      netRevenueMinor: revenue,
      saleEligible: eligible,
      currency: row.grandtotal.code,
    }
    const order = await tx.order.upsert({
      where: { userId_shopId_externalId: key },
      create: { ...key, ...fields },
      update: fields,
    })
    for (const item of row.transactions ?? []) {
      if (item.price.code !== order.currency)
        throw new Error('Unexpected Etsy transaction currency')
      const itemKey = {
        userId: shop.userId,
        orderId: order.id,
        externalId: item.transaction_id,
      }
      const values = {
        listingRef: item.listing_id,
        quantity: item.quantity,
        amountMinor: item.price.minor * BigInt(item.quantity),
      }
      await tx.orderItem.upsert({
        where: { userId_orderId_externalId: itemKey },
        create: { ...itemKey, ...values },
        update: values,
      })
    }
  }
const ledgerChange =
  (row: z.infer<typeof ledgerSchema>): Change =>
  async (tx, shop) => {
    const key = { ...identifier(shop), externalId: row.entry_id }
    const fields = {
      amountMinor: BigInt(row.amount),
      currency: row.currency,
      kind: row.ledger_type,
      referenceId: row.reference_id,
      referenceType: row.reference_type,
      postedAt: row.created_timestamp,
    }
    await tx.shopLedgerEntry.upsert({
      where: { userId_shopId_externalId: key },
      create: { ...key, ...fields },
      update: fields,
    })
  }
const reviewChange =
  (row: z.infer<typeof reviewSchema>): Change =>
  async (tx, shop) => {
    if (row.shop_id !== shop.externalId)
      throw new Error('Unexpected Etsy review shop')
    const key = {
      ...identifier(shop),
      externalId: row.listing_id + '-' + epoch(row.created_timestamp),
    }
    const fields = {
      listingRef: row.listing_id,
      rating: row.rating,
      postedAt: row.created_timestamp,
    }
    await tx.shopReview.upsert({
      where: { userId_shopId_externalId: key },
      create: { ...key, ...fields },
      update: fields,
    })
  }
const apply =
  (changes: Change[]): Change =>
  async (tx, shop) => {
    for (const change of changes) await change(tx, shop)
  }

function demoPage(shop: Shop): Page {
  const at = shop.createdAt
  const listingId = '1000001'
  const price = { minor: 2400n, code: 'USD' }
  switch (shop.syncStep) {
    case 0:
      return {
        changes: async (tx, current) => {
          await tx.shop.update({
            where: { id: current.id },
            data: {
              name: 'Juniper Paper Studio',
              reviewCount: 1,
              reviewAverage: 5,
            },
          })
        },
      }
    case 1:
      return {
        changes: listingChange(
          {
            listing_id: listingId,
            shop_id: shop.externalId,
            title: 'Botanical stationery set',
            tags: ['stationery', 'botanical'],
            description:
              'Botanical stationery set with illustrated cards and envelopes for personal notes.',
            images: [{}, {}],
            price,
          },
          at,
        ),
      }
    case 2:
      return {
        changes: receiptChange({
          receipt_id: '2000001',
          created_timestamp: at,
          grandtotal: price,
          is_paid: true,
          transactions: [
            {
              transaction_id: '3000001',
              listing_id: listingId,
              quantity: 1,
              price,
            },
          ],
        }),
      }
    case 3:
      return {
        changes: ledgerChange({
          entry_id: '4000001',
          ledger_type: 'transaction_fee',
          amount: -156,
          currency: 'USD',
          reference_type: 'receipt',
          reference_id: '2000001',
          created_timestamp: at,
        }),
      }
    case 4:
      return {
        changes: reviewChange({
          shop_id: shop.externalId,
          listing_id: listingId,
          rating: 5,
          created_timestamp: at,
        }),
      }
    default:
      throw new Error('Unexpected shop sync step')
  }
}

async function realPage(
  client: EtsyClient,
  shop: Shop,
  token: string,
): Promise<Page> {
  const path = '/shops/' + shop.externalId
  const started = shop.syncStartedAt ?? new Date()
  const since = shop.lastSyncedAt
  const query = new URLSearchParams({
    limit: String(pageSize),
    offset: String(shop.syncOffset),
  })
  const paginated = <T>(
    result: { count: number; results: T[] },
    mapper: (value: T) => Change,
    nextWindow?: number,
  ): Page => ({
    changes: apply(result.results.map(mapper)),
    more:
      result.results.length === pageSize &&
      shop.syncOffset + pageSize < result.count,
    nextWindow,
  })
  switch (shop.syncStep) {
    case 0: {
      const profile = profileSchema.parse(await client.read(path, token))
      if (profile.shop_id !== shop.externalId) throw new EtsyAuthorization()
      return {
        changes: async (tx, current) => {
          await tx.shop.update({
            where: { id: current.id },
            data: {
              name: profile.shop_name,
              currency: profile.currency_code,
              reviewCount: profile.review_count,
              reviewAverage: profile.review_average,
              providerCreatedAt: profile.created_timestamp,
            },
          })
        },
      }
    }
    case 1: {
      query.set('state', listingStates[shop.syncWindow])
      query.set('includes', 'Images')
      const result = page(
        listingSchema,
        await client.read(path + '/listings', token, query),
      )
      return paginated(
        result,
        (row) => listingChange(row, started),
        shop.syncWindow + 1 < listingStates.length
          ? shop.syncWindow + 1
          : undefined,
      )
    }
    case 2: {
      query.set('sort_on', 'updated')
      query.set('sort_order', 'asc')
      query.set('max_last_modified', String(epoch(started)))
      if (since) query.set('min_last_modified', String(epoch(since)))
      const result = page(
        receiptSchema,
        await client.read(path + '/receipts', token, query),
      )
      return paginated(result, receiptChange)
    }
    case 3: {
      const start =
        since?.getTime() ??
        shop.providerCreatedAt?.getTime() ??
        started.getTime() - 3 * month
      const lower = Math.min(start + shop.syncWindow * month, started.getTime())
      const upper = Math.min(lower + month - 1000, started.getTime())
      query.set('min_created', String(epoch(new Date(lower))))
      query.set('max_created', String(epoch(new Date(upper))))
      const result = page(
        ledgerSchema,
        await client.read(
          path + '/payment-account/ledger-entries',
          token,
          query,
        ),
      )
      return paginated(
        result,
        ledgerChange,
        upper < started.getTime() - 999 ? shop.syncWindow + 1 : undefined,
      )
    }
    case 4: {
      query.set('max_created', String(epoch(started)))
      if (since) query.set('min_created', String(epoch(since)))
      const result = page(
        reviewSchema,
        await client.read(path + '/reviews', token, query),
      )
      return paginated(result, reviewChange)
    }
    default:
      throw new Error('Unexpected shop sync step')
  }
}

async function accessToken(db: Database, client: EtsyClient, shop: Shop) {
  if (!shop.accountId || !client.available) throw new EtsyAuthorization()
  const accountId = shop.accountId
  const outcome = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${accountId}::uuid AND "userId" = ${shop.userId}::uuid FOR UPDATE`
      const account = await tx.account.findFirst({
        where: { id: accountId, userId: shop.userId, provider: 'ETSY' },
      })
      if (!account) return null
      try {
        const credentials = client.open(
          shop.userId,
          account.subject,
          account.keyId,
          account.sealedCredentials,
        )
        if ((account.expiresAt?.getTime() ?? 0) > Date.now() + 90_000)
          return credentials.access
        const next = await client.refresh(credentials.refresh)
        await tx.account.update({
          where: { userId_id: { userId: shop.userId, id: accountId } },
          data: {
            sealedCredentials: client.seal(
              shop.userId,
              account.subject,
              next.credentials,
            ),
            keyId: client.keyId,
            expiresAt: next.expiresAt,
            scopes: next.scopes ?? account.scopes,
          },
        })
        return next.credentials.access
      } catch (error) {
        if (!(error instanceof EtsyAuthorization)) throw error
        await tx.account.update({
          where: { userId_id: { userId: shop.userId, id: accountId } },
          data: { sealedCredentials: null, expiresAt: null, keyId: null },
        })
        await tx.shop.updateMany({
          where: { userId: shop.userId, accountId, status: 'ACTIVE' },
          data: { status: 'NEEDS_REAUTH', syncStatus: 'FAILED' },
        })
        return null
      }
    },
    { timeout: 12_000 },
  )
  if (!outcome) throw new EtsyAuthorization()
  return outcome
}

async function runSync(db: Database, client: EtsyClient, payload: SyncPayload) {
  const where = {
    ...guardedShop(payload),
    syncStatus: { in: ['RUNNING', 'QUEUED'] as ('RUNNING' | 'QUEUED')[] },
  }
  await db.shop.updateMany({
    where: { ...where, syncStartedAt: null },
    data: { syncStartedAt: new Date(), syncStatus: 'RUNNING' },
  })
  await db.shop.updateMany({ where, data: { syncStatus: 'RUNNING' } })
  for (;;) {
    const shop = await db.shop.findFirst({ where })
    if (!shop) return
    if (shop.syncStep >= syncSteps.length) {
      await db.shop.updateMany({
        where,
        data: { lastSyncedAt: shop.syncStartedAt, syncStatus: 'COMPLETE' },
      })
      return
    }
    const next =
      shop.provider === 'DEMO'
        ? demoPage(shop)
        : await realPage(client, shop, await accessToken(db, client, shop))
    const advanced = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM shops WHERE id = ${shop.id}::uuid AND "userId" = ${shop.userId}::uuid FOR UPDATE`
      const latest = await tx.shop.findFirst({
        where: {
          ...where,
          syncStep: shop.syncStep,
          syncOffset: shop.syncOffset,
          syncWindow: shop.syncWindow,
        },
      })
      if (!latest) return false
      await next.changes(tx, latest)
      const stepFinished = !next.more && next.nextWindow === undefined
      await tx.shop.update({
        where: { id: shop.id },
        data: {
          syncStep: shop.syncStep + Number(stepFinished),
          syncOffset: next.more ? shop.syncOffset + pageSize : 0,
          syncWindow: next.more ? shop.syncWindow : (next.nextWindow ?? 0),
        },
      })
      return true
    })
    if (!advanced) return
  }
}

export async function startShopWorker() {
  const config = readConfig()
  const db = new Database(config)
  const cache = new Cache(config)
  await db.onModuleInit()
  await cache.onModuleInit()
  const client = new EtsyClient(config, cache)
  const keywordProvider = new KeywordProvider(client, cache)
  const keywords = new KeywordsService(db, cache, keywordProvider)
  const marketProvider = new MarketProvider(client, keywordProvider, cache, db)
  const market = new MarketService(config, db, marketProvider, keywords)
  const watch = new WatchService(
    config,
    db,
    cache,
    marketProvider,
    market,
    keywords,
    new Mailer(config),
  )
  let watching: Promise<void> | undefined
  const observeWatch = () => {
    if (watching || config.NODE_ENV === 'test') return
    watching = watch
      .daily()
      .catch(() => console.warn('Competitor watch cycle unavailable'))
      .finally(() => {
        watching = undefined
      })
  }
  const watchScheduler = setInterval(observeWatch, 60_000)
  observeWatch()
  let observing: Promise<void> | undefined
  const observe = () => {
    if (observing || config.NODE_ENV === 'test') return
    observing = keywords
      .snapshotTracked()
      .catch(() => console.warn('Keyword snapshot cycle unavailable'))
      .finally(() => {
        observing = undefined
      })
  }
  const keywordScheduler = setInterval(observe, 60_000)
  observe()
  const jobs = new ShopQueue(config)
  await jobs.queue.waitUntilReady()
  const worker = new Worker(
    queueName,
    async (job, token) => {
      const payload = syncPayload.parse(job.data)
      try {
        await runSync(db, client, payload)
      } catch (error) {
        if (error instanceof EtsyRetry && token) {
          await job.moveToDelayed(
            Date.now() + error.delayMs + Math.floor(Math.random() * 350),
            token,
          )
          throw new DelayedError()
        }
        if (error instanceof EtsyAuthorization) {
          await db.shop.updateMany({
            where: guardedShop(payload),
            data: { status: 'NEEDS_REAUTH', syncStatus: 'FAILED' },
          })
          return
        }
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          await db.shop.updateMany({
            where: guardedShop(payload),
            data: { syncStatus: 'FAILED' },
          })
        }
        throw new Error('Shop synchronization failed')
      }
    },
    { connection: redisConnection(config.REDIS_URL), concurrency: 3 },
  )
  worker.on('error', () => console.warn('Shop sync worker unavailable'))
  await worker.waitUntilReady()
  let scanning: Promise<void> | undefined
  const scan = () => {
    if (scanning || config.NODE_ENV === 'test') return
    scanning = (async () => {
      const due = new Date(Date.now() - hour)
      await db.shop.updateMany({
        where: {
          status: 'ACTIVE',
          syncStatus: { in: ['IDLE', 'COMPLETE', 'FAILED'] },
          AND: [
            { OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: due } }] },
            {
              OR: [{ syncRequestedAt: null }, { syncRequestedAt: { lt: due } }],
            },
          ],
        },
        data: {
          syncVersion: { increment: 1 },
          syncRequestedAt: new Date(),
          syncStartedAt: null,
          syncStep: 0,
          syncOffset: 0,
          syncWindow: 0,
          syncStatus: 'QUEUED',
        },
      })
      const active = await db.shop.findMany({
        where: { status: 'ACTIVE', syncStatus: { in: ['QUEUED', 'RUNNING'] } },
        select: { id: true, userId: true, syncVersion: true },
      })
      for (const shop of active) {
        const payload = {
          shopId: shop.id,
          userId: shop.userId,
          syncVersion: shop.syncVersion,
        }
        const job = await jobs.enqueue(payload)
        if ((await job.getState()) === 'failed') {
          await db.shop.updateMany({
            where: {
              ...guardedShop(payload),
              syncStatus: { in: ['QUEUED', 'RUNNING'] },
            },
            data: { syncStatus: 'FAILED' },
          })
        }
      }
    })()
      .catch(() => console.warn('Shop sync scheduling failed'))
      .finally(() => {
        scanning = undefined
      })
  }
  scan()
  const scheduler = setInterval(scan, 30_000)
  return async () => {
    clearInterval(scheduler)
    clearInterval(keywordScheduler)
    clearInterval(watchScheduler)
    await watching
    await observing
    await scanning
    await worker.close()
    await jobs.onModuleDestroy()
    cache.onModuleDestroy()
    await db.onModuleDestroy()
  }
}
