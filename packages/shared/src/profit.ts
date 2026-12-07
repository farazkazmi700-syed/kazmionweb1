import { z } from 'zod'

export const currencyCode = z.string().regex(/^[A-Z]{3}$/)
export const costDecimal = z
  .string()
  .trim()
  .regex(/^\d{1,9}(?:\.\d{1,3})?$/)
export const profitRangeSchema = z
  .object({
    shopId: z.uuid(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    currency: currencyCode.optional(),
  })
  .strict()
export const listingCostSchema = z
  .object({
    currency: currencyCode,
    unitCost: costDecimal,
    effectiveOn: z.iso.date(),
  })
  .strict()

export type ProfitRange = z.output<typeof profitRangeSchema>
export type ListingCostInput = z.output<typeof listingCostSchema>
export type ProfitAmounts = {
  revenue: string
  fees: string
  ads: string
  shipping: string
  cogs: string
  totalCosts: string
  knownBalance: string
  profit: string | null
  margin: number | null
}
export type ProfitOrder = ProfitAmounts & {
  id: string
  reference: string
  orderedOn: string
  units: number
  missingCosts: number
}
export type ProfitProduct = ProfitAmounts & {
  id: string | null
  reference: string | null
  title: string
  units: number
  missingCosts: number
}
export type ProfitReport = {
  shop: {
    id: string
    name: string
    provider: 'DEMO' | 'ETSY'
    lastSyncedAt: string | null
  }
  from: string | null
  to: string
  earliest: string | null
  currency: string
  currencies: string[]
  canExport: boolean
  totals: ProfitAmounts
  orderCount: number
  averageOrderValue: string | null
  missingCosts: number
  unclassified: number
  unallocated: { fees: string; ads: string; shipping: string }
  products: ProfitProduct[]
  orders: ProfitOrder[]
  nextOrderCursor: string | null
}
export type ProfitAdReport = {
  currency: string
  spend: string
  attributedRevenue: null
  roas: null
  products: { id: string | null; title: string; spend: string }[]
}
export type CostListing = {
  id: string
  title: string
  currency: string
  externalId: string
}

export const podVendors = ['PRINTIFY', 'PRINTFUL'] as const
export const podConnectSchema = z
  .object({
    shopId: z.uuid(),
    vendor: z.enum(podVendors),
    store: z
      .string()
      .trim()
      .regex(/^[1-9][0-9]{0,15}$/),
    currency: currencyCode,
    token: z
      .string()
      .trim()
      .min(12)
      .max(1500)
      .regex(/^[\x21-\x7e]+$/),
  })
  .strict()
export type PodConnect = z.output<typeof podConnectSchema>
export type PodConnectionInfo = {
  id: string
  vendor: (typeof podVendors)[number]
  store: string
  currency: string
  connected: boolean
  hasMore: boolean
  lastSyncedAt: string | null
}
