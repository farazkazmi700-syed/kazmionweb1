import type { ProfitAmounts } from '@sellerscope/shared'
import { problem } from './http.js'

export type LedgerBucket = 'fees' | 'ads' | 'shipping'
export type Balance = Record<LedgerBucket | 'revenue' | 'cogs', bigint>
export const buckets = ['fees', 'ads', 'shipping'] as const
export const emptyBalance = (): Balance => ({
  revenue: 0n,
  fees: 0n,
  ads: 0n,
  shipping: 0n,
  cogs: 0n,
})

export function ledgerBucket(raw: string): LedgerBucket | null {
  const kind = raw.trim().toLowerCase().replace(/[- ]/g, '_')
  if (
    /^(?:etsy_ads|offsite_ads|promoted_listings|ad_fee|marketing_fee)(?:_|$)/.test(
      kind,
    )
  )
    return 'ads'
  if (/^(?:shipping_label|shipping_fee|postage)(?:_|$)/.test(kind))
    return 'shipping'
  if (
    /^(?:listing_fee|transaction_fee|processing_fee|payment_fee|payment_processing_fee|auto_renew|regulatory_operating_fee|fee)(?:_|$)/.test(
      kind,
    )
  )
    return 'fees'
  if (
    /^(?:listing|transaction|processing|regulatory_operating)_(?:credit|refund)$/.test(
      kind,
    )
  )
    return 'fees'
  return null
}

export function moveBalance(total: Balance, other: Balance) {
  for (const name of ['revenue', 'cogs', ...buckets] as const)
    total[name] += other[name]
}

export function profitAmounts(
  value: Balance,
  complete: boolean,
): ProfitAmounts {
  const total = value.fees + value.ads + value.shipping + value.cogs
  const balance = value.revenue - total
  return {
    revenue: String(value.revenue),
    fees: String(value.fees),
    ads: String(value.ads),
    shipping: String(value.shipping),
    cogs: String(value.cogs),
    totalCosts: String(total),
    knownBalance: String(balance),
    profit: complete ? String(balance) : null,
    margin:
      complete && value.revenue > 0n
        ? Number((balance * 10_000n) / value.revenue) / 100
        : null,
  }
}

export function distribute(amount: bigint, weights: bigint[]) {
  const sum = weights.reduce((a, b) => a + b, 0n)
  const scale = sum > 0n ? sum : BigInt(weights.length)
  let used = 0n
  return weights.map((weight, index) => {
    if (index === weights.length - 1) return amount - used
    const piece = (amount * (sum > 0n ? weight : 1n)) / scale
    used += piece
    return piece
  })
}

export function decimalMinor(value: string, currency: string) {
  if (!Intl.supportedValuesOf('currency').includes(currency))
    throw problem(422, 'INVALID_CURRENCY', 'Use a supported currency code.')
  const digits =
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > digits)
    throw problem(
      422,
      'INVALID_COST_PRECISION',
      'Use the correct number of decimals for this currency.',
    )
  return (
    BigInt(whole) * 10n ** BigInt(digits) +
    BigInt(fraction.padEnd(digits, '0') || '0')
  )
}

export const csvField = (value: string) =>
  '"' +
  (/^[=+\-@\t\r]/.test(value) && !/^-\d+(?:\.\d+)?$/.test(value) ? "'" : '') +
  value.replaceAll('"', '""') +
  '"'
