import { createHash } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import type { KeywordListing, KeywordScope } from '@sellerscope/shared'
import { normalizeKeyword } from '@sellerscope/shared'
import { z } from 'zod'
import { EtsyClient, EtsyRetry } from './etsy.js'
import { problem } from './http.js'
import { Cache } from './infra.js'

export const demoCategories = [
  { id: 'home', label: 'Home & Living' },
  { id: 'stationery', label: 'Paper & Party Supplies' },
  { id: 'jewelry', label: 'Jewelry' },
]
const concepts = [
  [
    'botanical stationery',
    'stationery',
    'botanical',
    'stationery set',
    'wedding invitation',
    'pressed flower',
    'note cards',
  ],
  [
    'wedding invitation',
    'stationery',
    'wedding',
    'stationery set',
    'save the date',
    'bridal shower',
    'invitation suite',
  ],
  [
    'digital planner',
    'stationery',
    'digital planner',
    'weekly planner',
    'habit tracker',
    'goal journal',
    'printable planner',
  ],
  [
    'ceramic mug',
    'home',
    'ceramic mug',
    'coffee cup',
    'pottery gift',
    'stoneware mug',
    'handmade ceramic',
  ],
  [
    'wall art',
    'home',
    'gallery wall',
    'wall print',
    'botanical print',
    'wall decor',
    'printable art',
  ],
  [
    'soy candle',
    'home',
    'soy candle',
    'scented candle',
    'gift candle',
    'natural wax',
    'aromatherapy candle',
  ],
  [
    'silver necklace',
    'jewelry',
    'silver pendant',
    'layered necklace',
    'birthstone necklace',
    'minimalist jewelry',
    'sterling silver',
  ],
  [
    'pearl earrings',
    'jewelry',
    'pearl stud',
    'bridal earrings',
    'pearl jewelry',
    'drop earrings',
    'wedding jewelry',
  ],
]
const currencies: Record<KeywordScope['country'], string> = {
  US: 'USD',
  GB: 'GBP',
  CA: 'CAD',
  AU: 'AUD',
  DE: 'EUR',
  FR: 'EUR',
  PK: 'USD',
}
export const seedNumber = (value: string) =>
  createHash('sha256').update(value).digest().readUInt32BE(0)
export function demoSuggestions(query: string, category: string) {
  return concepts
    .filter((entry) => category === 'all' || entry[1] === category)
    .flatMap(([head, , ...tags]) => [head, ...tags])
    .filter((phrase) => !query || phrase.startsWith(query))
    .slice(0, 8)
}
export type EvidenceListing = KeywordListing & {
  reviews: number | null
  velocity: number | null
}
export type MarketEvidence = {
  count: number | null
  listings: EvidenceListing[]
  baseline: number | null
  clickRate: number | null
}
const publicListing = z.object({
  listing_id: z.number().int().positive().transform(String),
  title: z.string().max(600),
  tags: z.array(z.string().max(100)).max(50).nullish(),
  language: z.string().nullish(),
  num_favorers: z.number().int().nonnegative().nullish(),
  price: z.object({
    amount: z.number().int().nonnegative(),
    divisor: z.number().int().positive(),
    currency_code: z.string().regex(/^[A-Z]{3}$/),
  }),
  url: z.string().nullish(),
})
const publicUrl = (url: string | null | undefined) => {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' &&
      ['www.etsy.com', 'etsy.com'].includes(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
      ? parsed.origin + parsed.pathname
      : null
  } catch {
    return null
  }
}

@Injectable()
export class KeywordProvider {
  constructor(
    private readonly etsy: EtsyClient,
    private readonly cache: Cache,
  ) {}
  get source(): 'DEMO' | 'ETSY' {
    return this.etsy.available ? 'ETSY' : 'DEMO'
  }

  async options() {
    if (this.source === 'DEMO') return demoCategories
    const key = 'keywords:etsy-taxonomy'
    const cached = await this.cache.get(key).catch(() => null)
    if (cached) return JSON.parse(cached) as typeof demoCategories
    try {
      const value = z
        .object({
          results: z.array(
            z.object({ id: z.number().int().positive(), name: z.string() }),
          ),
        })
        .parse(await this.etsy.read('/seller-taxonomy/nodes'))
      const categories = value.results.map((node) => ({
        id: String(node.id),
        label: node.name,
      }))
      await this.cache
        .set(key, JSON.stringify(categories), 'EX', 86400)
        .catch(() => undefined)
      return categories
    } catch {
      return []
    }
  }

  categories(scope: KeywordScope) {
    if (scope.category === 'all') return
    if (
      this.source === 'DEMO'
        ? !demoCategories.some((x) => x.id === scope.category)
        : !/^\d+$/.test(scope.category)
    ) {
      throw problem(
        422,
        'KEYWORD_CATEGORY',
        'Choose a category available for this data source.',
      )
    }
  }

  demo(keyword: string, scope: KeywordScope): MarketEvidence {
    const basis = seedNumber(
      keyword +
        ':' +
        scope.country +
        ':' +
        scope.language +
        ':' +
        scope.category,
    )
    const source = concepts.find(
      ([head, category, ...tags]) =>
        (scope.category === 'all' || category === scope.category) &&
        [head, ...tags].some(
          (phrase) => phrase.includes(keyword) || keyword.includes(phrase),
        ),
    )
    const synonyms = source?.slice(2) ?? [
      'personalized ' + keyword,
      keyword + ' gift',
      keyword + ' set',
      keyword + ' design',
      'handmade ' + keyword,
    ]
    const listings = Array.from({ length: 50 }, (_, i) => {
      const random = seedNumber(keyword + ':' + i + ':' + scope.category)
      const alternate = synonyms[i % synonyms.length]
      return {
        id: 'demo-' + basis + '-' + (i + 1),
        title: [
          keyword,
          alternate,
          ['studio edition', 'gift set', 'custom design', 'classic collection'][
            i % 4
          ],
        ]
          .filter((word, pos, all) => all.indexOf(word) === pos)
          .join(' · '),
        tags: [
          ...new Set([
            keyword,
            alternate,
            synonyms[(i + 1) % synonyms.length],
            i % 2 ? 'handmade gift' : 'small studio',
          ]),
        ],
        priceMinor: 650 + (random % 8400),
        currency: currencies[scope.country],
        favorites: 30 + (random % (130 + (basis % 900))),
        reviews: 12 + (random % 450),
        velocity: random % (7 + (basis % 48)),
        url: null,
      }
    })
    return {
      count: 400 + (basis % 60000),
      listings,
      baseline: 7500 + (basis % 26000),
      clickRate: 0.09 + (basis % 12) / 100,
    }
  }

  async observation(
    keyword: string,
    scope: KeywordScope,
  ): Promise<MarketEvidence> {
    this.categories(scope)
    if (this.source === 'DEMO') return this.demo(keyword, scope)
    try {
      const parameters = new URLSearchParams({
        keywords: keyword,
        buyer_country: scope.country,
        currency: currencies[scope.country],
        limit: '50',
        is_safe: 'true',
      })
      if (scope.category !== 'all')
        parameters.set('taxonomy_id', scope.category)
      const response = z
        .object({
          count: z.number().int().nonnegative(),
          results: z.array(publicListing).max(50),
        })
        .parse(await this.etsy.read('/listings/active', undefined, parameters))
      const distinct = new Map<string, EvidenceListing>()
      for (const row of response.results) {
        if (row.language && row.language.split('-')[0] !== scope.language)
          continue
        const digits =
          new Intl.NumberFormat('en', {
            style: 'currency',
            currency: row.price.currency_code,
          }).resolvedOptions().maximumFractionDigits ?? 2
        const amount = Math.round(
          (row.price.amount / row.price.divisor) * 10 ** digits,
        )
        if (!Number.isSafeInteger(amount)) continue
        distinct.set(row.listing_id, {
          id: row.listing_id,
          title: row.title,
          tags: (row.tags ?? []).map(normalizeKeyword),
          priceMinor: amount,
          currency: row.price.currency_code,
          favorites: row.num_favorers ?? null,
          reviews: null,
          velocity: null,
          url: publicUrl(row.url),
        })
      }
      return {
        count: response.count,
        listings: [...distinct.values()],
        baseline: null,
        clickRate: null,
      }
    } catch (error) {
      if (error instanceof EtsyRetry)
        throw Object.assign(
          problem(
            429,
            'ETSY_RATE',
            'Etsy rate limited this search. Try again shortly.',
          ),
          { retryAfter: Math.max(1, Math.ceil(error.delayMs / 1000)) },
        )
      throw problem(
        503,
        'KEYWORD_PROVIDER',
        'Etsy keyword search is temporarily unavailable.',
      )
    }
  }
}
