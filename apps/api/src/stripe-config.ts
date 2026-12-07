import { billingIntervals, paidPlans } from '@sellerscope/shared'
import { z } from 'zod'

const priceId = z.string().regex(/^price_[A-Za-z0-9]+$/)
const catalog = z
  .record(z.enum(paidPlans), z.record(z.enum(billingIntervals), priceId))
  .refine(
    (value) => new Set(Object.values(value).flatMap(Object.values)).size === 6,
    'Stripe price IDs must be unique',
  )

export const stripePriceIds = z
  .string()
  .max(4096)
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text) as unknown
    } catch {
      context.addIssue({
        code: 'custom',
        message: 'Expected a JSON Stripe price catalog',
      })
      return z.NEVER
    }
  })
  .pipe(catalog)
