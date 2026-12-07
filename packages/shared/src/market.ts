import { z } from 'zod'
import { normalizeKeyword } from './keywords.js'

export const marketId = z.string().regex(/^(?:demo|etsy)-[1-9][0-9]{0,15}$/)
const term = z.string().max(100).transform(normalizeKeyword).default('')
const numberFilter = (max: number) =>
  z
    .union([
      z.number(),
      z
        .string()
        .regex(/^\d+(?:\.\d{1,2})?$/)
        .transform(Number),
    ])
    .pipe(z.number().min(0).max(max))
    .optional()
const common = {
  q: term,
  order: z.enum(['asc', 'desc']).default('desc'),
  cursor: z
    .string()
    .regex(/^\d{1,6}\.[0-9a-f]{24}$/)
    .optional(),
}
export const productSearch = z
  .object({
    ...common,
    category: z
      .string()
      .regex(/^(all|[a-z]{2,20}|\d{1,12})$/)
      .default('all'),
    kind: z.enum(['all', 'physical', 'digital']).default('all'),
    minPrice: numberFilter(100000),
    maxPrice: numberFilter(100000),
    minShopAge: numberFilter(240),
    minSales: numberFilter(1000000),
    maxCompetition: numberFilter(100),
    sort: z
      .enum([
        'relevance',
        'price',
        'sales',
        'revenue',
        'favorites',
        'reviews',
        'newest',
        'demand',
        'visibility',
        'conversion',
      ])
      .default('relevance'),
  })
  .strict()
  .refine((value) => (value.minPrice ?? 0) <= (value.maxPrice ?? 100000), {
    path: ['maxPrice'],
    message: 'Maximum price must be at least the minimum',
  })
export const shopSearch = z
  .object({
    ...common,
    mode: z.enum(['name', 'niche']).default('name'),
    sort: z
      .enum(['relevance', 'sales', 'revenue', 'reviews', 'newest'])
      .default('relevance'),
  })
  .strict()
export type ProductSearch = z.output<typeof productSearch>
export type ShopSearch = z.output<typeof shopSearch>
export type MarketSource = 'DEMO' | 'ETSY'
export type MarketMoney = { minor: number; currency: string }
export type MarketImage =
  { demoTile: number; url?: never } | { url: string; demoTile?: never }
export type MarketProduct = {
  id: string
  title: string
  shopId: string
  shopName: string
  category: string
  categoryLabel: string
  kind: 'physical' | 'digital' | null
  source: MarketSource
  image: MarketImage | null
  price: MarketMoney | null
  tags: string[]
  createdAt: string | null
  sales: number | null
  revenue: MarketMoney | null
  favorites: number | null
  reviews: number | null
  demand: number | null
  visibility: number | null
  competition: number | null
  conversion: number | null
  bestseller: boolean | null
  shopCreatedAt: string | null
  url: string | null
}
export type MarketShopSummary = {
  id: string
  name: string
  source: MarketSource
  location: string | null
  createdAt: string | null
  favorites: number | null
  reviews: number | null
  rating: number | null
  activeListings: number | null
  sales: number | null
  revenue: MarketMoney | null
  niches: string[]
  url: string | null
}
export type MarketMonth = {
  month: string
  price: MarketMoney | null
  reviews: number | null
  sales: number | null
  revenue: MarketMoney | null
}
export type ProductDetail = MarketProduct & {
  history: MarketMonth[]
  similar: MarketProduct[]
}
export type MarketShopDetail = MarketShopSummary & {
  top: MarketProduct[]
  recent: MarketProduct[]
  recentLocked: boolean
  categories: { label: string; count: number }[]
  prices: { min: number; max: number | null; count: number; currency: string }[]
  reviewsHistory: MarketMonth[]
  performance: { allowed: boolean; history: MarketMonth[] }
  sampledListings: number
  isPartial: boolean
}
export type MarketPage<T> = {
  rows: T[]
  locked: number
  nextCursor: string | null
  source: MarketSource
}
export type MarketOptions = {
  source: MarketSource
  categories: { id: string; label: string }[]
  demo: { products: number; shops: number; months: number } | null
}
export type MarketLibrary = {
  lists: { id: string; name: string; items: { id: string; title: string }[] }[]
  watch: { id: string; name: string }[]
}
export type MarketOpportunity = {
  category: string
  label: string
  growth: number | null
  competition: number | null
  sampleSize: number
}
