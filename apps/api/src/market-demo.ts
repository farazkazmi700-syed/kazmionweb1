import { competitionScore, demandScore } from '@sellerscope/shared'
import type {
  MarketMonth,
  MarketOpportunity,
  MarketProduct,
  MarketShopSummary,
} from '@sellerscope/shared'
import { monthKeys } from './keyword-estimates.js'

const shopCount = 2000
const perShop = 25
const monthsPerYear = 12
export const demoMarketSize = {
  products: shopCount * perShop,
  shops: shopCount,
  months: monthsPerYear,
}
const niches = [
  {
    id: 'ceramics',
    label: 'Ceramics',
    product: 'Ceramic Mug',
    terms: ['stoneware', 'pottery', 'coffee cup', 'ceramic'],
    rate: 0.08,
  },
  {
    id: 'stationery',
    label: 'Stationery',
    product: 'Botanical Stationery Set',
    terms: [
      'paper',
      'stationery',
      'wedding invitation',
      'notecards',
      'botanical',
    ],
    rate: 0.1,
  },
  {
    id: 'jewelry',
    label: 'Jewelry',
    product: 'Silver Pendant Necklace',
    terms: ['jewelry', 'silver necklace', 'pendant', 'accessories'],
    rate: 0.07,
  },
  {
    id: 'candles',
    label: 'Candles',
    product: 'Soy Wax Candle',
    terms: ['candle', 'soy wax', 'home fragrance', 'amber'],
    rate: 0.1,
  },
  {
    id: 'wall-art',
    label: 'Wall Art',
    product: 'Botanical Wall Print',
    terms: ['wall art', 'wall print', 'decor', 'printable'],
    rate: 0.12,
  },
  {
    id: 'textiles',
    label: 'Textiles',
    product: 'Embroidered Cotton Tote',
    terms: ['tote', 'fabric', 'textiles', 'embroidered'],
    rate: 0.08,
  },
]
export const demoMarketCategories = niches.map(({ id, label }) => ({
  id,
  label,
}))
const editions = [
  'Juniper',
  'Cedar',
  'Meadow',
  'Stillwater',
  'Willow',
  'Riverstone',
  'Linden',
  'Aster',
  'Fern',
  'Ash',
  'Oak',
  'Slate',
  'Hazel',
  'Pine',
  'Ivy',
  'Clover',
]
const workshops = [
  'Works',
  'Studio',
  'House',
  'Workshop',
  'Goods',
  'Collective',
  'Craft',
  'Atelier',
]
const locations = ['US', 'GB', 'CA', 'AU', 'DE', 'FR', 'NL', 'IE']
const day = 86_400_000
const today = new Date(new Date().toISOString().slice(0, 10)).getTime()
const dated = (days: number) => new Date(today - days * day).toISOString()
const id = (value: number) => `demo-${value}`
const ordinal = (value: string) => Number(value.slice(5))
const currency = 'USD'
const random = (seed: number, salt: number, limit: number) => {
  let value = Math.imul(seed + salt, 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) % limit
}
const money = (minor: number) => ({ minor, currency })
const productCount = demoMarketSize.products
const months = monthKeys(new Date(today))
const latestReviewVelocity = (number: number) => 1 + random(number, 34, 29)
const candidateNiche = (shopIdx: number, sku: number) =>
  (sku < 19 ? shopIdx : shopIdx + 1 + (sku % 3)) % niches.length

function makeProduct(index: number, shop: MarketShopSummary): MarketProduct {
  const shopNumber = Math.floor((index - 1) / perShop) + 1
  const sku = (index - 1) % perShop
  const category = candidateNiche(shopNumber, sku)
  const niche = niches[category]
  const favorites = 15 + random(index, 71, 1550)
  const reviews = 7 + random(index, 72, 610)
  const velocity = latestReviewVelocity(index)
  const kind =
    (category === 4 && sku % 2 === 0) || (category === 1 && sku % 4 === 0)
      ? 'digital'
      : 'physical'
  const price = money(
    kind === 'digital'
      ? 350 + random(index, 3, 1800)
      : 1000 + random(index, 3, 9700),
  )
  const sales = Math.round(velocity / niche.rate)
  const title = `${editions[(sku + shopNumber) % editions.length]} ${niche.product} · ${String(sku + 1).padStart(2, '0')}`
  const visibility = Math.round(
    (100 *
      Array.from(
        { length: 5 },
        (_, i) => 1 / Math.log2(2 + random(index, 13 + i, 29)),
      ).reduce((total, x) => total + x, 0)) /
      5,
  )
  const demand = Math.round(demandScore(favorites, velocity) ?? 0)
  const traffic = Math.round(sales / (0.015 + random(index, 91, 36) / 1000))
  const shopDays = Math.round((today - Date.parse(shop.createdAt!)) / day)
  const observedCount = Math.round(productCount / niches.length)
  return {
    id: id(index),
    title,
    shopId: shop.id,
    shopName: shop.name,
    category: niche.id,
    categoryLabel: niche.label,
    kind,
    source: 'DEMO',
    image: { demoTile: category },
    price,
    tags: niche.terms,
    createdAt: dated(7 + random(index, 4, Math.min(1100, shopDays - 6))),
    sales,
    revenue: money(sales * price.minor),
    favorites,
    reviews,
    demand,
    visibility,
    competition: Math.round(
      competitionScore(observedCount, favorites, reviews) ?? 0,
    ),
    conversion: Math.round(10000 * Math.min(1, sales / traffic)) / 100,
    bestseller: false,
    shopCreatedAt: shop.createdAt,
    url: null,
  }
}
function makeShop(number: number): MarketShopSummary {
  const category = niches[number % niches.length]
  const studio =
    editions[Math.floor((number - 1) / workshops.length) % editions.length]
  const name = `${studio} ${category.label} ${workshops[(number - 1) % workshops.length]} ${String(Math.ceil(number / (workshops.length * editions.length))).padStart(2, '0')}`
  return {
    id: id(number),
    name,
    source: 'DEMO',
    location: locations[random(number, 12, locations.length)],
    createdAt: dated(90 + random(number, 22, 3200)),
    favorites: 0,
    reviews: 0,
    rating: Math.round((4.2 + random(number, 31, 80) / 100) * 10) / 10,
    activeListings: perShop,
    sales: 0,
    revenue: money(0),
    niches: [category.label, ...category.terms],
    url: null,
  }
}
let cached:
  | {
      products: MarketProduct[]
      shops: MarketShopSummary[]
      niches: MarketOpportunity[]
    }
  | undefined
export function demoMarket() {
  if (cached) return cached
  const shops = Array.from({ length: shopCount }, (_, index) =>
    makeShop(index + 1),
  )
  const products = Array.from({ length: productCount }, (_, index) => {
    const shop = shops[Math.floor(index / perShop)]
    const item = makeProduct(index + 1, shop)
    shop.favorites! += item.favorites!
    shop.reviews! += item.reviews!
    shop.sales! += item.sales!
    shop.revenue!.minor += item.revenue!.minor
    return item
  })
  const byCategory = niches.map(({ id }) =>
    products.filter((item) => item.category === id),
  )
  const opportunity = byCategory.map((group, index) => {
    const sorted = group.map((product) => product.sales!).sort((a, b) => a - b)
    const threshold = sorted[Math.ceil(sorted.length * 0.95) - 1]
    let previous = 0,
      current = 0,
      pressure = 0
    for (const product of group) {
      product.bestseller = product.sales! >= threshold
      previous += monthlyVelocity(ordinal(product.id), 5, index)
      current += monthlyVelocity(ordinal(product.id), 11, index)
      pressure += product.competition!
    }
    return {
      category: niches[index].id,
      label: niches[index].label,
      sampleSize: group.length,
      growth: Math.round(((current - previous) / Math.max(previous, 1)) * 100),
      competition: Math.round(pressure / group.length),
    }
  })
  cached = { shops, products, niches: opportunity }
  return cached
}
const monthlyVelocity = (value: number, month: number, category: number) => {
  const base = latestReviewVelocity(value)
  const slope = [0.75, 1.3, 0.5, 1.1, -0.4, 0.25][category]
  return Math.max(
    0,
    Math.round(
      base +
        (month - 11) * slope +
        (month === 11 ? 0 : random(value, 112 + month, 7) - 3),
    ),
  )
}
export function demoProductHistory(product: MarketProduct): MarketMonth[] {
  const number = ordinal(product.id)
  const category = niches.findIndex((item) => item.id === product.category)
  return months.map((month, index) => {
    if (month < product.createdAt!.slice(0, 7))
      return { month, price: null, reviews: null, sales: null, revenue: null }
    const reviews = monthlyVelocity(number, index, category)
    const sales = Math.round(reviews / niches[category].rate)
    const observed = money(
      Math.max(
        100,
        product.price!.minor +
          (index === 11 ? 0 : random(number, 302 + index, 9) * 50 - 200),
      ),
    )
    return {
      month,
      price: observed,
      reviews,
      sales,
      revenue: money(sales * observed.minor),
    }
  })
}
export function demoShopProducts(shop: MarketShopSummary) {
  const first = (ordinal(shop.id) - 1) * perShop
  return demoMarket().products.slice(first, first + perShop)
}
export function demoShopHistory(products: MarketProduct[]): MarketMonth[] {
  const rows = products.map(demoProductHistory)
  return months.map((month, index) => {
    const points = rows
      .map((row) => row[index])
      .filter((value) => value.sales !== null)
    return {
      month,
      price: null,
      reviews: points.length
        ? points.reduce((total, x) => total + x.reviews!, 0)
        : null,
      sales: points.length
        ? points.reduce((total, x) => total + x.sales!, 0)
        : null,
      revenue: points.length
        ? money(points.reduce((total, x) => total + x.revenue!.minor, 0))
        : null,
    }
  })
}
export function demoAffinity(categories: MarketOpportunity[], owned: string[]) {
  const tokens = new Set(
    owned
      .flatMap((text) => text.toLowerCase().split(/[^a-z]+/))
      .filter((token) => token.length > 2),
  )
  const related = categories.map((row) => {
    const group = niches.find((niche) => niche.id === row.category)!
    const phrases = new Set(
      [...group.terms, group.product.toLowerCase()].flatMap((term) =>
        term.split(/[^a-z]+/),
      ),
    )
    const affinity = [...phrases].filter((word) => tokens.has(word)).length
    return {
      row,
      score:
        affinity * 20 + (row.growth ?? 0) - (row.competition ?? 100) * 0.65,
    }
  })
  return related
    .sort((a, b) => b.score - a.score || a.row.label.localeCompare(b.row.label))
    .map(({ row }) => row)
}
