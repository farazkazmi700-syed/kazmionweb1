import {
  clicksEstimate,
  competitionScore,
  demandScore,
  keywordModelVersion,
  nicheScore,
  normalizeKeyword,
  searchesEstimate,
  trendDelta,
  trendLabel,
} from '@sellerscope/shared'
import type {
  KeywordDetails,
  KeywordScope,
  TrendPoint,
} from '@sellerscope/shared'
import { seedNumber } from './keyword-provider.js'
import type { MarketEvidence } from './keyword-provider.js'

const round = (value: number | null) =>
  value === null ? null : Math.round(value)
const monthKey = (date: Date) => date.toISOString().slice(0, 7)
export const utcDay = (date = new Date()) =>
  new Date(date.toISOString().slice(0, 10))
export function monthKeys(now: Date) {
  return Array.from({ length: 12 }, (_, i) =>
    monthKey(
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 12 + i, 1)),
    ),
  )
}
const median = (values: (number | null)[]) => {
  const observed = values
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b)
  const i = Math.floor(observed.length / 2)
  return !observed.length
    ? null
    : observed.length % 2
      ? observed[i]
      : (observed[i - 1] + observed[i]) / 2
}
const words = (text: string) =>
  normalizeKeyword(text).match(/[\p{L}\p{N}]+/gu) ?? []
const stop = new Set([
  'and',
  'the',
  'for',
  'with',
  'from',
  'set',
  'studio',
  'edition',
  'gift',
  'design',
  'collection',
  'custom',
  'classic',
])
const trigrams = (text: string) => {
  const padded = '  ' + text + ' '
  return new Set(
    Array.from({ length: padded.length - 2 }, (_, i) => padded.slice(i, i + 3)),
  )
}
function similarity(a: string, b: string) {
  const left = trigrams(a),
    right = trigrams(b)
  const shared = [...left].filter((part) => right.has(part)).length
  return shared / (left.size + right.size - shared)
}
export function relatedKeywords(
  query: string,
  sample: MarketEvidence['listings'],
) {
  const frequencies = new Map<
    string,
    { df: number; tag: number; weight: number }
  >()
  const topic = new Set(words(query))
  for (const entry of sample) {
    const title = words(entry.title)
    const phrases = new Map<string, number>()
    for (let size = 2; size <= 3; size++)
      for (let i = 0; i + size <= title.length; i++) {
        const phrase = title.slice(i, i + size)
        if (
          !stop.has(phrase[0]) &&
          !stop.has(phrase.at(-1)!) &&
          phrase.some((word) => !topic.has(word))
        ) {
          const key = phrase.join(' ')
          phrases.set(key, (phrases.get(key) ?? 0) + 1)
        }
      }
    const tags = new Set(
      entry.tags.map(normalizeKeyword).filter((tag) => words(tag).length > 1),
    )
    for (const tag of tags) phrases.set(tag, (phrases.get(tag) ?? 0) + 3)
    for (const [phrase, count] of phrases) {
      if (phrase === query || phrase.length > 100) continue
      const current = frequencies.get(phrase) ?? { df: 0, tag: 0, weight: 0 }
      current.df++
      if (tags.has(phrase)) current.tag++
      current.weight += Math.min(count, 6)
      frequencies.set(phrase, current)
    }
  }
  return [...frequencies]
    .filter(([, x]) => x.df >= 2 || x.tag >= 1)
    .map(([phrase, value]) => ({
      phrase,
      score:
        Math.log1p(value.weight) *
          (1 + Math.log((sample.length + 1) / (value.df + 1))) +
        similarity(query, phrase) * 3 +
        Math.min(value.tag, 10) * 0.8,
    }))
    .sort((a, b) => b.score - a.score || a.phrase.localeCompare(b.phrase))
    .slice(0, 60)
    .map((value) => value.phrase)
}

export function metricSummary(
  id: string,
  keyword: string,
  scope: KeywordScope,
  source: 'DEMO' | 'ETSY',
  evidence: MarketEvidence,
  history: TrendPoint[],
  related: string[],
  now: Date,
): KeywordDetails {
  const s = evidence.listings
  const enough = s.length >= 5
  const favorites = median(s.map((x) => x.favorites))
  const reviews = median(s.map((x) => x.reviews))
  const velocity = median(s.map((x) => x.velocity))
  const demand = enough ? demandScore(favorites, velocity) : null
  const competition = enough
    ? competitionScore(evidence.count, favorites, reviews)
    : null
  const searches = searchesEstimate(demand, evidence.baseline)
  const derived =
    source === 'DEMO' && demand !== null
      ? monthKeys(now).map((month, i) => {
          const seed = seedNumber(keyword + scope.country)
          const slope = ([-2.8, 0, 2.8] as const)[seed % 3]
          const wave = 2 * Math.sin(i * 1.3 + (seed % 13))
          const value = Math.max(
            0,
            Math.min(100, demand + (i - 11) * slope + wave),
          )
          return {
            month,
            demand: Math.round(value),
            searches: searchesEstimate(value, evidence.baseline),
          }
        })
      : monthKeys(now).map(
          (month) =>
            history.find((x) => x.month === month) ?? {
              month,
              demand: null,
              searches: null,
            },
        )
  const trend = trendDelta(derived.map((x) => x.demand))
  const primaryCurrency = s[0]?.currency
  const priced = s.filter((x) => x.currency === primaryCurrency)
  const averagePrice = priced.length
    ? {
        minor: Math.round(
          priced.reduce((sum, x) => sum + x.priceMinor, 0) / priced.length,
        ),
        currency: primaryCurrency,
      }
    : null
  const favoriteReadings = s.flatMap((item) =>
    item.favorites === null ? [] : [item.favorites],
  )
  const tags = new Map<string, number>()
  for (const listing of s)
    for (const tag of new Set(listing.tags))
      tags.set(tag, (tags.get(tag) ?? 0) + 1)
  const prices = primaryCurrency
    ? [0, 1000, 2500, 5000, 10000].map((min, i, all) => ({
        min,
        max: all[i + 1] ?? Number.MAX_SAFE_INTEGER,
        currency: primaryCurrency,
        count: priced.filter(
          (x) => x.priceMinor >= min && x.priceMinor < (all[i + 1] ?? Infinity),
        ).length,
      }))
    : []
  return {
    id,
    keyword,
    ...scope,
    source,
    monthlySearches: searches,
    clicks: clicksEstimate(searches, evidence.clickRate),
    competition: round(competition),
    results: evidence.count,
    demand: round(demand),
    score:
      demand === null || competition === null
        ? null
        : round(nicheScore(demand, competition, trend)),
    trend: trendLabel(trend),
    averagePrice,
    averageFavorites: favoriteReadings.length
      ? round(
          favoriteReadings.reduce((sum, x) => sum + x, 0) /
            favoriteReadings.length,
        )
      : null,
    history: derived,
    confidence:
      s.length >= 40 && evidence.baseline !== null && velocity !== null
        ? 'high'
        : s.length >= 15 && favorites !== null && trend !== null
          ? 'medium'
          : 'low',
    observedAt: now.toISOString(),
    sampleSize: s.length,
    modelVersion: keywordModelVersion,
    listings: s
      .slice(0, 10)
      .map(({ id, title, tags, priceMinor, currency, favorites, url }) => ({
        id,
        title,
        tags,
        priceMinor,
        currency,
        favorites,
        url,
      })),
    tags: [...tags]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([tag, count]) => ({ tag, count })),
    variations: related.slice(0, 12),
    prices,
  }
}
