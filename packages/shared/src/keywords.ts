import { z } from 'zod'

export const keywordCountries = {
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  DE: 'Germany',
  FR: 'France',
  PK: 'Pakistan',
}
export const keywordLanguages = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
}
export const keywordTrends = ['rising', 'steady', 'falling'] as const
export const keywordSorts = [
  'relevance',
  'volume',
  'competition',
  'price',
  'favorites',
  'clicks',
  'score',
] as const
export const normalizeKeyword = (value: string) =>
  value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
export const keywordText = z
  .string()
  .max(120)
  .transform(normalizeKeyword)
  .pipe(
    z
      .string()
      .min(2)
      .max(100)
      .regex(/[\p{L}\p{N}]/u),
  )
export const keywordScope = z.object({
  country: z.enum(['US', 'GB', 'CA', 'AU', 'DE', 'FR', 'PK']).default('US'),
  language: z.enum(['en', 'de', 'fr', 'es', 'it']).default('en'),
  category: z
    .string()
    .regex(/^(?:all|home|stationery|jewelry|\d{1,12})$/)
    .default('all'),
})
const integerInput = (max: number) =>
  z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(0).max(max))
export const keywordSearch = keywordScope
  .extend({
    q: keywordText,
    minVolume: integerInput(10_000_000).optional(),
    maxCompetition: integerInput(100).optional(),
    minScore: integerInput(100).optional(),
    maxScore: integerInput(100).optional(),
    trend: z.enum(keywordTrends).optional(),
    sort: z.enum(keywordSorts).default('relevance'),
    order: z.enum(['asc', 'desc']).default('desc'),
    cursor: z
      .string()
      .regex(/^[0-9a-f]{20}\.[0-9]{1,4}$/)
      .optional(),
  })
  .strict()
  .refine((x) => (x.minScore ?? 0) <= (x.maxScore ?? 100), {
    path: ['maxScore'],
    message: 'Choose a maximum at or above the minimum',
  })

export type KeywordScope = z.output<typeof keywordScope>
export type KeywordSearch = z.output<typeof keywordSearch>
export type KeywordTrend = (typeof keywordTrends)[number]
export type TrendPoint = {
  month: string
  searches: number | null
  demand: number | null
}
export type KeywordListing = {
  id: string
  title: string
  tags: string[]
  priceMinor: number
  currency: string
  favorites: number | null
  url: string | null
}
export type KeywordRow = {
  id: string
  keyword: string
  country: string
  language: string
  category: string
  source: 'DEMO' | 'ETSY'
  monthlySearches: number | null
  clicks: number | null
  competition: number | null
  results: number | null
  demand: number | null
  score: number | null
  trend: KeywordTrend | null
  averagePrice: { minor: number; currency: string } | null
  averageFavorites: number | null
  history: TrendPoint[]
  confidence: 'low' | 'medium' | 'high'
  observedAt: string
  sampleSize: number
  modelVersion: string
}
export type KeywordDetails = KeywordRow & {
  listings: KeywordListing[]
  tags: { tag: string; count: number }[]
  variations: string[]
  prices: { min: number; max: number; currency: string; count: number }[]
}
export type KeywordResults = {
  rows: KeywordRow[]
  locked: number
  nextCursor: string | null
  canExport: boolean
}
export type KeywordOptions = {
  source: KeywordRow['source']
  categories: { id: string; label: string }[]
}
export type KeywordLibrary = {
  folders: { id: string; name: string }[]
  lists: {
    id: string
    name: string
    folderId: string | null
    items: { id: string; keyword: string; locale: string; category: string }[]
  }[]
  saved: { id: string; name: string; parameters: KeywordSearch }[]
  tracked: { id: string; keyword: string }[]
}

export const keywordModelVersion = 'keyword-v1'
const clamp = (value: number, min = 0, max = 100) =>
  Math.min(max, Math.max(min, value))
const scale = (value: number, anchor: number) =>
  clamp(Math.log1p(Math.max(0, value)) / Math.log1p(anchor), 0, 1)
function blend(signals: [number | null, number, number][]) {
  let weighted = 0
  let weight = 0
  for (const [value, contribution, anchor] of signals) {
    if (value === null || !Number.isFinite(value)) continue
    weighted += scale(value, anchor) * contribution
    weight += contribution
  }
  return weight ? (100 * weighted) / weight : null
}
export const competitionScore = (
  count: number | null,
  favorites: number | null,
  reviews: number | null,
) =>
  blend([
    [count, 0.6, 50_000],
    [favorites, 0.25, 1000],
    [reviews, 0.15, 500],
  ])
export const demandScore = (
  favorites: number | null,
  velocity: number | null,
) =>
  blend([
    [favorites, 0.45, 1000],
    [velocity, 0.55, 50],
  ])
export const nicheScore = (
  demand: number,
  competition: number,
  trend: number | null,
) =>
  clamp(
    0.55 * clamp(demand) +
      0.35 * (100 - clamp(competition)) +
      0.1 * 50 * (1 + clamp(trend ?? 0, -1, 1)),
  )
export const searchesEstimate = (
  demand: number | null,
  baseline: number | null,
) =>
  demand === null || baseline === null
    ? null
    : Math.round(baseline * (clamp(demand) / 100) ** 1.5)
export const clicksEstimate = (searches: number | null, rate: number | null) =>
  searches === null || rate === null
    ? null
    : Math.round(searches * clamp(rate, 0, 1))
export function trendDelta(months: (number | null)[]) {
  const last = months.slice(-6)
  if (last.length !== 6 || last.some((x) => x === null)) return null
  const sum = (values: (number | null)[]) =>
    values.reduce<number>((total, value) => total + (value ?? 0), 0)
  const before = sum(last.slice(0, 3)) / 3
  return clamp((sum(last.slice(3)) / 3 - before) / Math.max(before, 1), -1, 1)
}
export function trendLabel(delta: number | null): KeywordTrend | null {
  return delta === null
    ? null
    : delta > 0.1
      ? 'rising'
      : delta < -0.1
        ? 'falling'
        : 'steady'
}
