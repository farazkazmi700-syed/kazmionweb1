export const planNames = ['FREE', 'STARTER', 'GROWTH', 'PRO'] as const
export type PlanName = (typeof planNames)[number]
export const paidPlans = ['STARTER', 'GROWTH', 'PRO'] as const
export type PaidPlan = (typeof paidPlans)[number]
export const billingIntervals = ['month', 'year'] as const
export type BillingInterval = (typeof billingIntervals)[number]

type Entitlements = {
  name: string
  aiCreditsPerWeek: number
  shopLimit: number | null
  profitHistoryDays: number | null
  exportCsv: boolean
  researchRows: number | null
  watchHistoryDays: number
  watchTrends: boolean
  shopPerformance: boolean
}

export const plans: Record<PlanName, Entitlements> = {
  FREE: {
    name: 'Free',
    aiCreditsPerWeek: 3,
    shopLimit: 1,
    profitHistoryDays: 7,
    exportCsv: false,
    researchRows: 1,
    watchHistoryDays: 1,
    watchTrends: false,
    shopPerformance: false,
  },
  STARTER: {
    name: 'Starter',
    aiCreditsPerWeek: 10,
    shopLimit: 1,
    profitHistoryDays: 90,
    exportCsv: false,
    researchRows: null,
    watchHistoryDays: 7,
    watchTrends: false,
    shopPerformance: false,
  },
  GROWTH: {
    name: 'Growth',
    aiCreditsPerWeek: 25,
    shopLimit: 3,
    profitHistoryDays: 365,
    exportCsv: true,
    researchRows: null,
    watchHistoryDays: 30,
    watchTrends: true,
    shopPerformance: false,
  },
  PRO: {
    name: 'Pro',
    aiCreditsPerWeek: 75,
    shopLimit: null,
    profitHistoryDays: null,
    exportCsv: true,
    researchRows: null,
    watchHistoryDays: 30,
    watchTrends: true,
    shopPerformance: true,
  },
}

export type BillingOffer = {
  plan: PaidPlan
  interval: BillingInterval
  amountMinor: number
  currency: string
}
