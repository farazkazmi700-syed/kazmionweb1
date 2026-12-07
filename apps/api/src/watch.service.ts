import { HttpException, Inject, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { MarketWatch } from '@prisma/client'
import { plans } from '@sellerscope/shared'
import type {
  WatchEvidence,
  WatchFeed,
  WatchItem,
  WatchTarget,
  WatchTrend,
  WatchType,
} from '@sellerscope/shared'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { effectivePlan, entitlementSelect } from './entitlements.js'
import { problem } from './http.js'
import { Cache, Database, Mailer } from './infra.js'
import { utcDay } from './keyword-estimates.js'
import { KeywordsService } from './keywords.service.js'
import { MarketProvider } from './market-provider.js'
import { MarketService } from './market.service.js'
import { watchDiff } from './watch-diff.js'

const dayMs = 86_400_000
const batchSize = 30
const concurrency = 5
const leaseMs = 180_000
const retryMs = 900_000
type ObservationTarget = Pick<
  MarketWatch,
  'id' | 'userId' | 'kind' | 'targetId' | 'lastObservedOn'
>
const demoEpoch = Date.UTC(2026, 0, 1) / dayMs
const missing = () =>
  problem(404, 'WATCH_NOT_FOUND', 'This watched item is unavailable.')
const offset = (day: Date, days: number) =>
  new Date(day.valueOf() + days * dayMs)
const project = ({
  id,
  kind,
  targetId,
  name,
  inApp,
  email,
  lastObservedOn,
}: MarketWatch): WatchItem => ({
  id,
  kind,
  targetId,
  name,
  inApp,
  email,
  lastObservedOn: lastObservedOn?.toISOString() ?? null,
})

@Injectable()
export class WatchService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly db: Database,
    private readonly cache: Cache,
    private readonly provider: MarketProvider,
    private readonly market: MarketService,
    private readonly keywords: KeywordsService,
    private readonly mailer: Mailer,
  ) {}

  private get demoAdvance() {
    return (
      this.config.NODE_ENV !== 'production' && this.provider.source === 'DEMO'
    )
  }

  private async today(userId: string) {
    const actual = utcDay()
    if (!this.demoAdvance) return actual
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { watchDemoDay: true },
    })
    return user.watchDemoDay && user.watchDemoDay > actual
      ? user.watchDemoDay
      : actual
  }

  private async window(userId: string) {
    const [plan, asOf] = await Promise.all([
      this.keywords.plan(userId),
      this.today(userId),
    ])
    const { watchHistoryDays: days, watchTrends } = plans[plan]
    return { days, watchTrends, asOf, from: offset(asOf, 1 - days) }
  }

  async items(userId: string) {
    return (
      await this.db.marketWatch.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      })
    ).map(project)
  }

  async add(userId: string, kind: WatchTarget, targetId: string) {
    const name =
      kind === 'KEYWORD'
        ? (await this.keywords.resolve(userId, targetId)).normalized
        : await this.market.researchReference(userId, kind, targetId)
    const key = { userId, kind, targetId }
    return project(
      await this.db.marketWatch.upsert({
        where: { userId_kind_targetId: key },
        create: { ...key, name },
        update: { name },
      }),
    )
  }

  async settings(
    userId: string,
    id: string,
    settings: { inApp: boolean; email: boolean },
  ) {
    if (
      !(
        await this.db.marketWatch.updateMany({
          where: { id, userId },
          data: settings,
        })
      ).count
    )
      throw missing()
  }

  async remove(userId: string, id: string) {
    if (
      !(await this.db.marketWatch.deleteMany({ where: { id, userId } })).count
    )
      throw missing()
  }

  async feed(
    userId: string,
    {
      watchId,
      type,
      cursor,
    }: { watchId?: string; type?: WatchType; cursor?: string },
  ): Promise<WatchFeed> {
    const { days, asOf, from, watchTrends } = await this.window(userId)
    const range = { gte: from, lte: asOf }
    const filters = { userId, watchId, type, observedOn: range }
    const last = cursor
      ? await this.db.watchChange.findFirst({
          where: { ...filters, id: cursor },
          select: { id: true, observedOn: true },
        })
      : undefined
    if (cursor && !last)
      throw problem(422, 'WATCH_CURSOR', 'Reload the first page of changes.')
    const [events, summary, unread] = await Promise.all([
      this.db.watchChange.findMany({
        where: {
          ...filters,
          ...(last && {
            OR: [
              { observedOn: { lt: last.observedOn } },
              { observedOn: last.observedOn, id: { lt: last.id } },
            ],
          }),
        },
        orderBy: [{ observedOn: 'desc' }, { id: 'desc' }],
        take: 51,
      }),
      this.db.watchChange.groupBy({
        by: ['type'],
        where: {
          ...filters,
          observedOn: { gte: offset(asOf, 1 - Math.min(7, days)), lte: asOf },
        },
        _count: true,
      }),
      this.db.watchChange.count({
        where: { userId, observedOn: range, notified: true, readAt: null },
      }),
    ])
    return {
      days,
      trendAllowed: watchTrends,
      source: this.provider.source,
      demoAdvance: this.demoAdvance,
      asOf: asOf.toISOString(),
      events: events
        .slice(0, 50)
        .map(
          ({
            id,
            watchId,
            type,
            title,
            before,
            after,
            notified,
            observedOn,
            readAt,
          }) => ({
            id,
            watchId,
            type,
            title,
            before,
            after,
            notified,
            observedOn: observedOn.toISOString(),
            readAt: readAt?.toISOString() ?? null,
          }),
        ),
      summary: summary.map(({ type, _count }) => ({ type, count: _count })),
      unread,
      nextCursor: events.length > 50 ? events[49].id : null,
    }
  }

  async unread(userId: string) {
    const { from, asOf } = await this.window(userId)
    return this.db.watchChange.count({
      where: {
        userId,
        observedOn: { gte: from, lte: asOf },
        notified: true,
        readAt: null,
      },
    })
  }

  async readAlerts(userId: string) {
    const { from, asOf } = await this.window(userId)
    await this.db.watchChange.updateMany({
      where: {
        userId,
        observedOn: { gte: from, lte: asOf },
        notified: true,
        readAt: null,
      },
      data: { readAt: new Date() },
    })
  }

  async trend(userId: string, id: string): Promise<WatchTrend[]> {
    const { watchTrends, from, asOf } = await this.window(userId)
    if (!watchTrends)
      throw problem(
        403,
        'WATCH_TREND_PLAN',
        'Watch trends are available on Growth and Pro.',
      )
    if (
      !(await this.db.marketWatch.findFirst({
        where: { id, userId },
        select: { id: true },
      }))
    )
      throw missing()
    const rows = await this.db.watchSnapshot.findMany({
      where: { userId, watchId: id, observedOn: { gte: from, lte: asOf } },
      orderBy: { observedOn: 'asc' },
    })
    return rows.map(({ observedOn, evidence }) => {
      const { price, sales, demand } = evidence as WatchEvidence
      return { observedOn: observedOn.toISOString(), price, sales, demand }
    })
  }

  private async evidence(
    userId: string,
    { kind, targetId }: ObservationTarget,
    day: Date,
  ): Promise<WatchEvidence> {
    const simulated = this.provider.source === 'DEMO'
    const tick = Math.floor(day.valueOf() / dayMs) - demoEpoch
    if (kind === 'KEYWORD') {
      const demand = await this.keywords.watchDemand(userId, targetId)
      return {
        listings: [],
        price: null,
        sales: null,
        demand:
          simulated && demand !== null
            ? Math.min(94, demand) + (tick % 7)
            : demand,
      }
    }
    const shop = kind === 'SHOP' ? await this.provider.shop(targetId) : null
    const products = shop
      ? (await this.provider.forShop(shop)).products
      : [await this.provider.product(targetId)]
    const listings = products.map(({ id, title, price, sales, tags }) => ({
      id,
      title,
      price:
        simulated && price
          ? { ...price, minor: price.minor + (tick % 50) * 25 }
          : price,
      sales: simulated && sales !== null ? sales + tick : sales,
      tags: simulated && tick % 2 ? [...tags, 'seasonal decor'] : tags,
    }))
    if (simulated && shop && tick % 2 && listings.length > 1) listings.pop()
    return {
      listings,
      price: shop ? null : (listings[0]?.price ?? null),
      sales: shop
        ? simulated && shop.sales !== null
          ? shop.sales + tick
          : shop.sales
        : (listings[0]?.sales ?? null),
      demand: shop ? null : (products[0]?.demand ?? null),
    }
  }

  private async capture(
    item: ObservationTarget,
    day: Date,
    evidenceFor: () => Promise<WatchEvidence>,
    lease?: Date,
  ) {
    if (item.lastObservedOn && item.lastObservedOn >= day) return
    const evidence = await evidenceFor()
    await this.db.$transaction(async (tx) => {
      const where = { userId: item.userId, watchId: item.id }
      const claimed = await tx.marketWatch.updateMany({
        where: {
          id: item.id,
          userId: item.userId,
          nextCheckAt: lease,
          OR: [{ lastObservedOn: null }, { lastObservedOn: { lt: day } }],
        },
        data: { lastObservedOn: day, nextCheckAt: offset(day, 1) },
      })
      if (!claimed.count) return
      const current = await tx.marketWatch.findUniqueOrThrow({
        where: { id: item.id },
        select: { inApp: true, name: true },
      })
      const previous = await tx.watchSnapshot.findFirst({
        where: { ...where, observedOn: { lt: day } },
        orderBy: { observedOn: 'desc' },
      })
      await tx.watchSnapshot.create({
        data: { ...where, observedOn: day, evidence },
      })
      if (previous) {
        const changes = watchDiff(
          previous.evidence as WatchEvidence,
          evidence,
          current.name,
          item.kind,
        )
        if (changes.length)
          await tx.watchChange.createMany({
            data: changes.map((change) => ({
              ...where,
              ...change,
              observedOn: day,
              notified: current.inApp,
            })),
          })
      }
    })
  }

  async advance(userId: string) {
    if (!this.demoAdvance)
      throw problem(
        404,
        'WATCH_DEMO_DISABLED',
        'This demo action is unavailable.',
      )
    const today = await this.today(userId)
    const next = offset(today, 1)
    const items = await this.db.marketWatch.findMany({ where: { userId } })
    for (const item of items) {
      await this.capture(item, today, () => this.evidence(userId, item, today))
      await this.capture(item, next, () => this.evidence(userId, item, next))
    }
    await this.db.user.updateMany({
      where: {
        id: userId,
        OR: [{ watchDemoDay: null }, { watchDemoDay: { lt: next } }],
      },
      data: { watchDemoDay: next },
    })
  }

  async daily() {
    if (!(await this.cache.set('watch:daily:cycle', '1', 'EX', 55, 'NX')))
      return
    const day = utcDay()
    const now = new Date()
    const lease = new Date(now.valueOf() + leaseMs)
    const demoFilter = this.demoAdvance
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM users WHERE id = watch."userId" AND "watchDemoDay" > ${day}
        )`
      : Prisma.empty
    const due = await this.db.$queryRaw<ObservationTarget[]>`
      WITH due AS (
        SELECT watch.id
        FROM market_watch AS watch
        WHERE watch."nextCheckAt" <= ${now}
          AND (watch."lastObservedOn" IS NULL OR watch."lastObservedOn" < ${day})
          ${demoFilter}
        ORDER BY watch."nextCheckAt", watch.id
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE market_watch AS watch
      SET "nextCheckAt" = ${lease}
      FROM due WHERE watch.id = due.id
      RETURNING watch.id, watch."userId", watch.kind::text AS kind,
        watch."shopId" AS "targetId", watch."lastObservedOn"
    `
    const observations = new Map<string, Promise<WatchEvidence>>()
    const evidenceFor = (item: ObservationTarget) => {
      if (item.kind === 'KEYWORD') return this.evidence(item.userId, item, day)
      const key = item.kind + ':' + item.targetId
      const existing = observations.get(key)
      if (existing) return existing
      const evidence = this.evidence(item.userId, item, day)
      observations.set(key, evidence)
      return evidence
    }
    for (let index = 0; index < due.length; index += concurrency) {
      const results = await Promise.allSettled(
        due
          .slice(index, index + concurrency)
          .map((item) =>
            this.captureDue(item, day, lease, () => evidenceFor(item)),
          ),
      )
      if (results.some(({ status }) => status === 'rejected'))
        console.warn('Watch retry scheduling unavailable')
    }
    await this.sendDigests(offset(day, -1))
  }

  private async captureDue(
    item: ObservationTarget,
    day: Date,
    lease: Date,
    evidenceFor: () => Promise<WatchEvidence>,
  ) {
    try {
      await this.capture(item, day, evidenceFor, lease)
    } catch (error) {
      const status =
        error instanceof HttpException ? error.getStatus() : undefined
      const retryAfter =
        error instanceof Error &&
        'retryAfter' in error &&
        typeof error.retryAfter === 'number'
          ? error.retryAfter * 1000
          : 0
      const delay =
        status === 404 || status === 403 ? dayMs : Math.max(retryMs, retryAfter)
      await this.db.marketWatch.updateMany({
        where: { id: item.id, userId: item.userId, nextCheckAt: lease },
        data: { nextCheckAt: new Date(Date.now() + delay) },
      })
      if (status !== 404 && status !== 403)
        console.warn('Daily watch observation unavailable')
    }
  }

  async sendDigests(day: Date) {
    const matching = { observedOn: day, watch: { email: true } }
    const owners = await this.db.user.findMany({
      where: {
        emailVerifiedAt: { not: null },
        watchEmailEnabled: true,
        watchDigests: { none: { day } },
        marketWatch: {
          some: { email: true, events: { some: { observedOn: day } } },
        },
        ...(this.demoAdvance && {
          OR: [{ watchDemoDay: null }, { watchDemoDay: { lte: day } }],
        }),
      },
      select: {
        id: true,
        email: true,
        ...entitlementSelect,
      },
      take: 50,
      orderBy: { id: 'asc' },
    })
    for (const user of owners) {
      const plan = effectivePlan(user)
      const events = await this.db.watchChange.findMany({
        where: { ...matching, userId: user.id },
        select: { title: true, type: true, before: true, after: true },
        take: 21,
        orderBy: { id: 'asc' },
      })
      if (!events.length) continue
      const reserved = await this.db.watchDigest.createMany({
        data: { userId: user.id, day },
        skipDuplicates: true,
      })
      if (!reserved.count) continue
      const lines = events
        .slice(0, 20)
        .map(
          ({ title, type, before, after }) =>
            title.replace(/\s+/g, ' ') +
            ' — ' +
            type.toLowerCase().replaceAll('_', ' ') +
            (plans[plan].watchHistoryDays > 1 && after
              ? ' (' + (before ? before + ' → ' : '') + after + ')'
              : ''),
        )
      if (events.length > 20)
        lines.push(
          'Additional changes are available in Kazlytics subject to your plan history.',
        )
      const status = await this.mailer.sendWatchDigest(user.email, lines).then(
        () => 'SENT' as const,
        () => 'FAILED' as const,
      )
      await this.db.watchDigest.update({
        where: { userId_day: { userId: user.id, day } },
        data: { status },
      })
    }
  }
}
