import { createHash } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Keyword } from '@prisma/client'
import {
  keywordModelVersion,
  keywordScope,
  normalizeKeyword,
  plans,
} from '@sellerscope/shared'
import type {
  KeywordDetails,
  KeywordResults,
  KeywordRow,
  KeywordScope,
  KeywordSearch,
  TrendPoint,
} from '@sellerscope/shared'
import { z } from 'zod'
import { ownerPlan, paidResearchOwner } from './entitlements.js'
import { recordExport } from './export-usage.js'
import { problem } from './http.js'
import { Cache, Database } from './infra.js'
import { KeywordProvider, demoSuggestions } from './keyword-provider.js'
import { metricSummary, relatedKeywords, utcDay } from './keyword-estimates.js'

const hash = (input: unknown) =>
  createHash('sha256').update(JSON.stringify(input)).digest('hex')
const ttl = 900
const cachedTerms = z.array(z.string().max(100)).max(60)
const perPage = 25
const snapshotJson = (input: unknown) => input as Prisma.InputJsonValue
const missing = () =>
  problem(404, 'KEYWORD_NOT_FOUND', 'This keyword is unavailable.')
const gated = () =>
  problem(403, 'KEYWORD_PLAN_REQUIRED', 'This keyword requires a paid plan.')
const toRow = ({
  listings,
  tags,
  variations,
  prices,
  ...row
}: KeywordDetails): KeywordRow => {
  void [listings, tags, variations, prices]
  return row
}
const keywordKey = (
  provider: 'DEMO' | 'ETSY',
  normalized: string,
  scope: KeywordScope,
) => ({
  provider,
  normalized,
  locale: scope.country + ':' + scope.language,
  categoryKey: scope.category,
})
const scopeOf = (record: Keyword) =>
  keywordScope.parse({
    country: record.locale.split(':')[0],
    language: record.locale.split(':')[1],
    category: record.categoryKey,
  })
const valueOf = (row: KeywordRow, sort: KeywordSearch['sort']) => {
  switch (sort) {
    case 'volume':
      return row.monthlySearches
    case 'competition':
      return row.competition
    case 'price':
      return row.averagePrice?.minor ?? null
    case 'favorites':
      return row.averageFavorites
    case 'clicks':
      return row.clicks
    case 'score':
      return row.score
    default:
      return null
  }
}
const matches = (row: KeywordRow, filter: KeywordSearch) =>
  (filter.minVolume === undefined ||
    (row.monthlySearches !== null &&
      row.monthlySearches >= filter.minVolume)) &&
  (filter.maxCompetition === undefined ||
    (row.competition !== null && row.competition <= filter.maxCompetition)) &&
  (filter.minScore === undefined ||
    (row.score !== null && row.score >= filter.minScore)) &&
  (filter.maxScore === undefined ||
    (row.score !== null && row.score <= filter.maxScore)) &&
  (!filter.trend || row.trend === filter.trend)

@Injectable()
export class KeywordsService {
  private readonly optimizerInFlight = new Map<string, Promise<string[]>>()
  private readonly inFlight = new Map<string, Promise<KeywordRow[]>>()
  constructor(
    private readonly db: Database,
    private readonly cache: Cache,
    private readonly provider: KeywordProvider,
  ) {}
  get source() {
    return this.provider.source
  }

  async options() {
    return { source: this.source, categories: await this.provider.options() }
  }

  async plan(userId: string, db: Prisma.TransactionClient = this.db) {
    return ownerPlan(db, userId)
  }

  async resolve(
    userId: string,
    id: string,
    db: Prisma.TransactionClient = this.db,
  ) {
    const record = await db.keyword.findUnique({ where: { id } })
    if (!record || record.provider !== this.source) throw missing()
    const grant = await db.keywordAccess.findUnique({
      where: { userId_keywordId: { userId, keywordId: id } },
      select: { unlockedFree: true },
    })
    if (!grant || (!grant.unlockedFree && (await this.plan(userId)) === 'FREE'))
      throw gated()
    return record
  }

  private cacheKey(query: string, scope: KeywordScope) {
    return hash([
      keywordModelVersion,
      this.source,
      query,
      scope.country,
      scope.language,
      scope.category,
    ])
  }

  private async cached(key: string) {
    const value = await this.cache
      .get('keywords:search:' + key)
      .catch(() => null)
    if (value) return JSON.parse(value) as KeywordRow[]
    const existing = await this.db.keywordSearchCache.findUnique({
      where: { key },
    })
    if (!existing || existing.freshUntil <= new Date()) return null
    const rows = existing.payload as unknown as KeywordRow[]
    const remaining = Math.ceil(
      (existing.freshUntil.getTime() - Date.now()) / 1000,
    )
    if (remaining > 0)
      await this.cache
        .set('keywords:search:' + key, JSON.stringify(rows), 'EX', remaining)
        .catch(() => undefined)
    return rows
  }

  private async load(query: string, scope: KeywordScope, force = false) {
    this.provider.categories(scope)
    const key = this.cacheKey(query, scope)
    if (!force) {
      const rows = await this.cached(key)
      if (rows) return rows
    }
    const future = this.inFlight.get(key)
    if (future) return future
    const job = this.build(query, scope, key).finally(() =>
      this.inFlight.delete(key),
    )
    this.inFlight.set(key, job)
    return job
  }

  private async history(id: string) {
    if (this.source === 'DEMO') return []
    const from = new Date()
    from.setUTCDate(1)
    from.setUTCHours(0, 0, 0, 0)
    from.setUTCMonth(from.getUTCMonth() - 12)
    const snapshots = await this.db.keywordMetric.findMany({
      where: {
        keywordId: id,
        observedAt: { gte: from },
        modelVersion: keywordModelVersion,
      },
      select: { observedAt: true, estimates: true },
      orderBy: { observedAt: 'desc' },
      take: 366,
    })
    const months = new Map<string, TrendPoint>()
    for (const snapshot of snapshots) {
      const month = snapshot.observedAt.toISOString().slice(0, 7)
      const value = snapshot.estimates as {
        demand: number | null
        monthlySearches: number | null
      }
      if (!months.has(month))
        months.set(month, {
          month,
          demand: value.demand,
          searches: value.monthlySearches,
        })
    }
    return [...months.values()]
  }

  private async build(
    query: string,
    scope: KeywordScope,
    cacheKey: string,
  ): Promise<KeywordRow[]> {
    const evidence = await this.provider.observation(query, scope)
    const related = relatedKeywords(query, evidence.listings).filter(
      (value) => value.length >= 2,
    )
    const keys = [query, ...related]
    const seed = keywordKey(this.source, query, scope)
    await this.db.keyword.createMany({
      data: keys.map((normalized) => ({ ...seed, normalized })),
      skipDuplicates: true,
    })
    const records = await this.db.keyword.findMany({
      where: {
        provider: seed.provider,
        locale: seed.locale,
        categoryKey: seed.categoryKey,
        normalized: { in: keys },
      },
      select: { id: true, normalized: true },
    })
    if (this.source === 'ETSY' && related.length)
      await this.db.keyword.updateMany({
        where: {
          provider: seed.provider,
          locale: seed.locale,
          categoryKey: seed.categoryKey,
          normalized: { in: related },
          suggestible: false,
        },
        data: { suggestible: true },
      })
    const ids = new Map(records.map((record) => [record.normalized, record.id]))
    const now = new Date()
    const id = ids.get(query)!
    const primary = metricSummary(
      id,
      query,
      scope,
      this.source,
      evidence,
      await this.history(id),
      related,
      now,
    )
    const rows = [
      toRow(primary),
      ...related.map((text) => {
        const sample =
          this.source === 'DEMO'
            ? this.provider.demo(text, scope)
            : {
                count: null,
                baseline: null,
                clickRate: null,
                listings: evidence.listings.filter(
                  (x) =>
                    x.tags.includes(text) ||
                    normalizeKeyword(x.title).includes(text),
                ),
              }
        return toRow(
          metricSummary(
            ids.get(text)!,
            text,
            scope,
            this.source,
            sample,
            [],
            [],
            now,
          ),
        )
      }),
    ]
    const freshUntil = new Date(now.getTime() + ttl * 1000)
    await this.db.$transaction([
      this.db.keyword.update({
        where: { id },
        data: { detail: snapshotJson(primary) },
      }),
      this.db.keywordMetric.createMany({
        data: [
          {
            keywordId: id,
            observedAt: utcDay(),
            modelVersion: keywordModelVersion,
            evidence: snapshotJson({
              source: this.source,
              sampleSize: primary.sampleSize,
              resultCount: primary.results,
              calibrated: evidence.baseline !== null,
            }),
            estimates: snapshotJson({
              monthlySearches: primary.monthlySearches,
              demand: primary.demand,
              score: primary.score,
            }),
          },
        ],
        skipDuplicates: true,
      }),
      this.db.keywordSearchCache.upsert({
        where: { key: cacheKey },
        create: { key: cacheKey, payload: snapshotJson(rows), freshUntil },
        update: { payload: snapshotJson(rows), freshUntil },
      }),
    ])
    await this.cache
      .set('keywords:search:' + cacheKey, JSON.stringify(rows), 'EX', ttl)
      .catch(() => undefined)
    return rows
  }

  async grant(
    userId: string,
    keywordId: string,
    tx: Prisma.TransactionClient = this.db,
  ) {
    await tx.keywordAccess.upsert({
      where: { userId_keywordId: { userId, keywordId } },
      create: { userId, keywordId, unlockedFree: true },
      update: { unlockedFree: true },
    })
  }

  private ordered(rows: KeywordRow[], filter: KeywordSearch) {
    const selected = rows.filter((row) => matches(row, filter))
    if (filter.sort === 'relevance') return selected
    return selected.sort((a, b) => {
      const left = valueOf(a, filter.sort),
        right = valueOf(b, filter.sort)
      if (left === null) return right === null ? 0 : 1
      if (right === null) return -1
      return (filter.order === 'asc' ? 1 : -1) * (left - right)
    })
  }

  async search(userId: string, filter: KeywordSearch): Promise<KeywordResults> {
    const [plan, all] = await Promise.all([
      this.plan(userId),
      this.load(filter.q, keywordScope.parse(filter)),
    ])
    if (all[0]) await this.grant(userId, all[0].id)
    const { researchRows, exportCsv } = plans[plan]
    if (researchRows === null && all.length > 1)
      await this.db.keywordAccess.createMany({
        data: all.slice(1).map((row) => ({ userId, keywordId: row.id })),
        skipDuplicates: true,
      })
    const accessible = this.ordered(
      researchRows === null ? all : all.slice(0, researchRows),
      filter,
    )
    const { cursor, ...criteria } = filter
    const key = hash([userId, this.source, plan, criteria]).slice(0, 20)
    if (cursor && !cursor.startsWith(key + '.'))
      throw problem(
        422,
        'KEYWORD_CURSOR',
        'Restart your search after changing filters.',
      )
    const offset = cursor ? Number(cursor.split('.')[1]) : 0
    return {
      rows: accessible.slice(offset, offset + perPage),
      locked:
        researchRows === null ? 0 : Math.max(0, all.length - researchRows),
      nextCursor:
        offset + perPage < accessible.length
          ? key + '.' + (offset + perPage)
          : null,
      canExport: exportCsv,
    }
  }

  async export(userId: string, filter: KeywordSearch) {
    const plan = await this.plan(userId)
    if (!plans[plan].exportCsv)
      throw problem(
        403,
        'KEYWORD_EXPORT_PLAN',
        'CSV export requires Growth or Pro.',
      )
    const rows = this.ordered(
      await this.load(filter.q, keywordScope.parse(filter)),
      filter,
    )
    const field = (raw: unknown) => {
      const value = String(raw ?? '')
      return (
        '"' +
        (/^[\s\p{Cf}]*[=+@\-\t\r\n]/u.test(value) ? "'" : '') +
        value.replaceAll('"', '""') +
        '"'
      )
    }
    await recordExport(this.db, userId)
    return [
      'Keyword,Est. monthly searches,Est. clicks,Competition score,Observed matches,Niche score,Source',
      ...rows.map((row) =>
        [
          row.keyword,
          row.monthlySearches,
          row.clicks,
          row.competition,
          row.results,
          row.score,
          row.source,
        ]
          .map(field)
          .join(','),
      ),
    ].join('\r\n')
  }

  async suggestions(query: string, scope: KeywordScope) {
    this.provider.categories(scope)
    const seed = keywordKey(this.source, query, scope)
    const existing = query
      ? await this.db.$queryRaw<{ normalized: string }[]>`
      SELECT normalized FROM keywords
      WHERE suggestible AND provider::text = ${seed.provider} AND locale = ${seed.locale} AND "categoryKey" = ${seed.categoryKey}
        AND (normalized LIKE ${query.replace(/[\\%_]/g, '\\$&') + '%'} OR normalized % ${query})
      ORDER BY (normalized LIKE ${query.replace(/[\\%_]/g, '\\$&') + '%'}) DESC, similarity(normalized,${query}) DESC, normalized
      LIMIT 8
    `
      : []
    return [
      ...new Set([
        ...existing.map((v) => v.normalized),
        ...(this.source === 'DEMO'
          ? demoSuggestions(query, scope.category)
          : []),
      ]),
    ].slice(0, 8)
  }

  async detail(userId: string, id: string) {
    let record = await this.resolve(userId, id)
    const detail = record.detail as unknown as KeywordDetails | null
    if (detail && Date.now() - Date.parse(detail.observedAt) < ttl * 1000)
      return this.detailFor(userId, detail)
    await this.load(record.normalized, scopeOf(record))
    record = await this.db.keyword.findUniqueOrThrow({ where: { id } })
    if (!record.detail) throw missing()
    return this.detailFor(userId, record.detail as unknown as KeywordDetails)
  }

  private async detailFor(userId: string, detail: KeywordDetails) {
    return (await this.plan(userId)) === 'FREE'
      ? { ...detail, variations: [] }
      : detail
  }

  async track(userId: string, id: string, enabled: boolean) {
    if (!enabled) {
      await this.db.keywordAccess.updateMany({
        where: { userId, keywordId: id },
        data: { tracked: false },
      })
      return
    }
    await this.resolve(userId, id)
    await this.db.keywordAccess.upsert({
      where: { userId_keywordId: { userId, keywordId: id } },
      create: { userId, keywordId: id, tracked: enabled },
      update: { tracked: enabled },
    })
  }

  async gap(userId: string, id: string, shopId: string, keywordId: string) {
    const listing = await this.db.listing.findFirst({
      where: { id, userId, shopId, shop: { status: 'ACTIVE' } },
      select: { title: true, tags: true },
    })
    if (!listing)
      throw problem(404, 'LISTING_NOT_FOUND', 'This listing is unavailable.')
    const detail = await this.detail(userId, keywordId)
    const title =
      ' ' +
      normalizeKeyword(listing.title)
        .replace(/[^\p{L}\p{N} ]/gu, ' ')
        .replace(/\s+/g, ' ') +
      ' '
    const tags = new Set(listing.tags.map(normalizeKeyword))
    const available = detail.variations.length
      ? await this.load(detail.keyword, keywordScope.parse(detail))
      : []
    const scores = new Map(
      available.map((row) => [row.keyword, row.score ?? -1]),
    )
    const related = [...detail.variations].sort(
      (left, right) => (scores.get(right) ?? -1) - (scores.get(left) ?? -1),
    )
    return {
      title: listing.title,
      missing: [detail.keyword, ...related]
        .filter(
          (phrase) => !tags.has(phrase) && !title.includes(' ' + phrase + ' '),
        )
        .slice(0, 10),
    }
  }

  async listings(userId: string, shopId: string) {
    return await this.db.listing.findMany({
      where: { userId, shopId, shop: { status: 'ACTIVE' } },
      select: { id: true, title: true },
      orderBy: { title: 'asc' },
      take: 200,
    })
  }

  ensureKeyword(
    scope: KeywordScope,
    text: string,
    tx: Prisma.TransactionClient,
  ) {
    this.provider.categories(scope)
    const key = keywordKey(this.source, text, scope)
    return tx.keyword.upsert({
      where: { provider_normalized_locale_categoryKey: key },
      create: key,
      update: {},
      select: { id: true },
    })
  }

  optimizerTerms(query: string) {
    const scope: KeywordScope = {
      country: 'US',
      language: 'en',
      category: 'all',
    }
    const key = 'optimizer:terms:' + this.cacheKey(query, scope)
    const active = this.optimizerInFlight.get(key)
    if (active) return active
    const request = this.loadOptimizerTerms(query, scope, key).finally(() =>
      this.optimizerInFlight.delete(key),
    )
    this.optimizerInFlight.set(key, request)
    return request
  }

  private async loadOptimizerTerms(
    query: string,
    scope: KeywordScope,
    key: string,
  ) {
    const cached = await this.cache.get(key).catch(() => null)
    if (cached) {
      try {
        const terms = cachedTerms.safeParse(JSON.parse(cached))
        if (terms.success) return terms.data
      } catch {
        // Rebuild an unreadable cache entry from the provider.
      }
    }
    const sample = await this.provider.observation(query, scope)
    const terms = relatedKeywords(query, sample.listings).filter(
      (term) => term.length >= 2,
    )
    await this.cache
      .set(key, JSON.stringify(terms), 'EX', ttl)
      .catch(() => undefined)
    return terms
  }

  async watchDemand(userId: string, id: string) {
    const record = await this.resolve(userId, id)
    const rows = await this.load(record.normalized, scopeOf(record))
    return rows.find((row) => row.keyword === record.normalized)?.demand ?? null
  }

  async snapshotTracked() {
    const claim = 'keywords:daily:cycle'
    if (!(await this.cache.set(claim, '1', 'EX', 55, 'NX'))) return
    const due = await this.db.keyword.findMany({
      where: {
        provider: this.source,
        access: {
          some: {
            tracked: true,
            OR: [
              { unlockedFree: true },
              {
                user: paidResearchOwner,
              },
            ],
          },
        },
        metrics: {
          none: { observedAt: utcDay(), modelVersion: keywordModelVersion },
        },
      },
      take: 30,
      orderBy: { id: 'asc' },
    })
    for (const record of due) {
      try {
        await this.load(record.normalized, scopeOf(record), true)
      } catch {
        console.warn('Daily keyword observation unavailable')
      }
    }
    await this.db.keywordSearchCache.deleteMany({
      where: { freshUntil: { lt: new Date(Date.now() - 86400000) } },
    })
  }
}
