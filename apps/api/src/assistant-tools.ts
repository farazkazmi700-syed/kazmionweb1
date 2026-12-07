import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import {
  keywordSearch,
  productSearch,
  plans,
  profitRangeSchema,
  shopSearch,
  watchTypes,
} from '@sellerscope/shared'
import type { AssistantAnswer, AssistantTool } from '@sellerscope/shared'
import { z } from 'zod'
import { aiCreditsUsed, aiWeek } from './ai-credits.js'
import { input, problem } from './http.js'
import { featureEnabled } from './feature-flags.js'
import { Database } from './infra.js'
import { KeywordsService } from './keywords.service.js'
import { MarketService } from './market.service.js'
import { OptimizerService, optimizeRequest } from './optimizer.service.js'
import { ProfitService } from './profit.service.js'
import { tokenHash } from './tokens.js'
import { WatchService } from './watch.service.js'

const requestId = z
  .uuid()
  .optional()
  .describe('Reuse this UUID to retry a tool call without another charge.')
const query = z.string().trim().min(2).max(100)
const field = z.string().trim().min(1).max(600)
const retryMs = 120_000

export const assistantToolInputs = {
  search_products: z.object({ q: query, requestId }).strict(),
  get_keyword_metrics: z.object({ q: query, requestId }).strict(),
  find_shops: z
    .object({ q: query, mode: z.enum(['name', 'niche']).optional(), requestId })
    .strict(),
  get_shop_profit: profitRangeSchema.extend({ requestId }),
  list_competitor_changes: z
    .object({
      watchId: z.uuid().optional(),
      type: z.enum(watchTypes).optional(),
      requestId,
    })
    .strict(),
  optimize_listing: z
    .object({
      reference: field,
      owned: z.boolean().optional(),
      keyword: query.optional(),
      requestId,
    })
    .strict(),
} satisfies Record<AssistantTool, z.ZodType>

export const assistantToolDescriptions = {
  search_products: 'Find Etsy marketplace products by keyword.',
  get_keyword_metrics: 'Find keyword estimates and observed competition.',
  find_shops: 'Find marketplace shops by name or niche.',
  get_shop_profit:
    'Get a profit summary for an active shop owned by the caller.',
  list_competitor_changes:
    'List recent changes to items watched by the caller.',
  optimize_listing:
    'Score a listing and identify improvements without changing it.',
} satisfies Record<AssistantTool, string>

const unavailable = () =>
  problem(
    503,
    'ASSISTANT_UNAVAILABLE',
    'The assistant is temporarily unavailable.',
  )
const format = (
  rows: AssistantAnswer['rows'],
  columns: string[],
  sources: AssistantAnswer['sources'],
  summary: string,
): AssistantAnswer => ({ summary, columns, rows, sources })

@Injectable()
export class AssistantTools {
  constructor(
    private readonly db: Database,
    private readonly keywords: KeywordsService,
    private readonly market: MarketService,
    private readonly profit: ProfitService,
    private readonly watch: WatchService,
    private readonly optimizer: OptimizerService,
  ) {}

  async charge<T extends Prisma.InputJsonObject>(
    owner: string,
    key: string,
    payload: unknown,
    execute: () => Promise<T>,
    conversationId?: string,
  ): Promise<T> {
    if (!(await featureEnabled(this.db, 'seller_assistant')))
      throw unavailable()
    const fingerprint = tokenHash(JSON.stringify(payload))
    const reserved = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${owner}::uuid FOR UPDATE`
      const now = new Date()
      const { week } = aiWeek(now)
      const plan = await this.keywords.plan(owner, tx)
      const existing = await tx.creditLedger.findUnique({
        where: { userId_key: { userId: owner, key } },
      })
      if (existing) {
        if (existing.fingerprint !== fingerprint)
          throw problem(
            409,
            'REQUEST_KEY_REUSED',
            'Use a new request ID for changed inputs.',
          )
        if (existing.completedAt) {
          if (existing.plan !== plan)
            throw problem(
              409,
              'REQUEST_STALE',
              'Use a new request after changing plans.',
            )
          if (!conversationId) {
            if (now.valueOf() - existing.completedAt.valueOf() >= retryMs)
              throw problem(
                409,
                'REQUEST_STALE',
                'Use a new request ID after the retry window.',
              )
            return { state: 'reread' as const }
          }
          if (!existing.result) throw unavailable()
          return { state: 'replay' as const, result: existing.result as T }
        }
        if (existing.expiresAt > now)
          throw problem(
            409,
            'REQUEST_PENDING',
            'This request is still running. Retry shortly.',
          )
        await tx.creditLedger.delete({ where: { id: existing.id } })
      }
      if (
        (await aiCreditsUsed(tx, owner, week, now)) >=
        plans[plan].aiCreditsPerWeek
      )
        throw problem(
          429,
          'AI_CREDITS_EXHAUSTED',
          'Your weekly AI credits are used up.',
        )
      const { id } = await tx.creditLedger.create({
        data: {
          userId: owner,
          conversationId,
          key,
          fingerprint,
          plan,
          week,
          expiresAt: new Date(now.valueOf() + retryMs),
        },
        select: { id: true },
      })
      return { state: 'reserved' as const, id }
    })
    if (reserved.state === 'replay') return reserved.result
    if (reserved.state === 'reread') return execute()
    let result: T
    try {
      result = await execute()
    } catch (error) {
      await this.db.creditLedger
        .deleteMany({ where: { id: reserved.id, completedAt: null } })
        .catch(() => undefined)
      throw error
    }
    const finished = await this.db.creditLedger.updateMany({
      where: {
        id: reserved.id,
        expiresAt: { gt: new Date() },
        ...(conversationId && { conversationId }),
      },
      data: {
        result: conversationId ? result : Prisma.DbNull,
        completedAt: new Date(),
      },
    })
    if (!finished.count) throw unavailable()
    return result
  }

  run(
    owner: string,
    name: AssistantTool,
    raw: unknown,
    context?: { conversationId: string; requestKey: string },
  ) {
    const { requestId, ...args } = input<
      z.output<(typeof assistantToolInputs)[AssistantTool]>
    >(assistantToolInputs[name], raw)
    const key = context
      ? `chat:${context.conversationId}:${context.requestKey}:tool`
      : 'mcp:' + (requestId ?? randomUUID())
    return this.charge(
      owner,
      key,
      [name, args],
      () => this.lookup(owner, name, args),
      context?.conversationId,
    )
  }

  private async lookup(
    owner: string,
    name: AssistantTool,
    args: unknown,
  ): Promise<AssistantAnswer> {
    switch (name) {
      case 'search_products': {
        const filter = input(productSearch, args)
        const result = await this.market.products(owner, filter)
        const visible = result.rows.slice(0, 8)
        return format(
          visible.map((row) => [
            row.title,
            row.shopName,
            row.price?.minor ?? null,
            row.price?.currency ?? null,
            row.sales,
            row.source,
          ]),
          [
            'Listing',
            'Shop',
            'Price (minor units)',
            'Currency',
            'Estimated sales',
            'Source',
          ],
          visible.length
            ? visible.map((row) => ({
                label: row.title,
                path: '/app/products/' + row.id,
              }))
            : [
                {
                  label: 'Product Finder',
                  path: '/app/products?q=' + encodeURIComponent(filter.q),
                },
              ],
          `Showing ${visible.length} available product matches for “${filter.q}”.`,
        )
      }
      case 'get_keyword_metrics': {
        const filter = input(keywordSearch, args)
        const result = await this.keywords.search(owner, filter)
        const visible = result.rows.slice(0, 8)
        return format(
          visible.map((row) => [
            row.keyword,
            row.monthlySearches,
            row.competition,
            row.score,
            row.source,
          ]),
          [
            'Keyword',
            'Estimated monthly searches',
            'Competition',
            'Niche score',
            'Source',
          ],
          visible.length
            ? visible.map((row) => ({
                label: row.keyword,
                path: '/app/keywords/' + row.id,
              }))
            : [
                {
                  label: 'Keyword Finder',
                  path: '/app/keywords?q=' + encodeURIComponent(filter.q),
                },
              ],
          `Showing ${visible.length} available keyword estimates for “${filter.q}”.`,
        )
      }
      case 'find_shops': {
        const filter = input(shopSearch, args)
        const result = await this.market.shops(owner, filter)
        const visible = result.rows.slice(0, 8)
        return format(
          visible.map((row) => [
            row.name,
            row.activeListings,
            row.reviews,
            row.sales,
            row.source,
          ]),
          ['Shop', 'Active listings', 'Reviews', 'Estimated sales', 'Source'],
          visible.length
            ? visible.map((row) => ({
                label: row.name,
                path: '/app/market-shops/' + row.id,
              }))
            : [
                {
                  label: 'Shop Finder',
                  path: '/app/market-shops?q=' + encodeURIComponent(filter.q),
                },
              ],
          `Showing ${visible.length} available shops for “${filter.q}”.`,
        )
      }
      case 'get_shop_profit': {
        const report = await this.profit.report(
          owner,
          input(profitRangeSchema, args),
        )
        return format(
          [
            [
              report.totals.revenue,
              report.totals.totalCosts,
              report.totals.profit,
              report.orderCount,
              report.currency,
              report.shop.provider,
            ],
          ],
          [
            'Revenue (minor units)',
            'Costs (minor units)',
            'Profit (minor units)',
            'Orders',
            'Currency',
            'Source',
          ],
          [{ label: 'Profit reports', path: '/app/profit' }],
          report.from && report.to
            ? `Profit summary for ${report.shop.name}, ${report.from} through ${report.to} UTC.`
            : `No synced reporting range is available for ${report.shop.name}.`,
        )
      }
      case 'list_competitor_changes': {
        const result = await this.watch.feed(
          owner,
          input(assistantToolInputs.list_competitor_changes, args),
        )
        const visible = result.events.slice(0, 8)
        return format(
          visible.map((event) => [
            event.title,
            event.type,
            event.observedOn.slice(0, 10),
          ]),
          ['Change', 'Type', 'Date (UTC)'],
          [{ label: 'Competitor Watch', path: '/app/watch' }],
          `Showing ${visible.length} recent changes in your ${result.days}-day watch window.`,
        )
      }
      case 'optimize_listing': {
        const { reference, owned, keyword } = input(
          assistantToolInputs.optimize_listing,
          args,
        )
        const rating = await this.optimizer.analyze(
          owner,
          input(
            optimizeRequest,
            owned
              ? { kind: 'owned', id: reference, keyword }
              : { kind: 'public', reference, keyword },
          ),
        )
        const { title, tags, description, images, overall } = rating.scores
        const sections = {
          Title: title,
          Tags: tags,
          Description: description,
          Images: images,
        }
        return format(
          Object.entries(sections).map(([label, section]) => [
            label,
            section.score,
            section.checks.find((check) => !check.passed)?.label ??
              'All checks passed',
          ]),
          ['Section', 'Score', 'First improvement'],
          [{ label: 'Listing Optimizer', path: '/app/optimizer' }],
          `Overall listing score: ${overall}/100 (${rating.source.toLowerCase()} source).`,
        )
      }
    }
  }
}
