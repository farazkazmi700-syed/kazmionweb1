import { z } from 'zod'

export const emailSchema = z
  .email()
  .max(254)
  .transform((email) => email.toLowerCase())
export const passwordSchema = z
  .string()
  .min(12, 'Use at least 12 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Include a letter')
  .regex(/[0-9]/, 'Include a number')
export const signupSchema = z
  .object({ email: emailSchema, password: passwordSchema })
  .strict()
export const loginSchema = z
  .object({ email: emailSchema, password: z.string().min(1).max(128) })
  .strict()
export const emailFormSchema = z.object({ email: emailSchema }).strict()
export const opaqueTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
export const tokenFormSchema = z.object({ token: opaqueTokenSchema }).strict()
export const resetSchema = tokenFormSchema.extend({ password: passwordSchema })
export const roleSchema = z.enum(['USER', 'ADMIN'])
export type Role = z.infer<typeof roleSchema>
export type PublicUser = { id: string; email: string; role: Role }
export type AuthResult = {
  accessToken: string
  expiresIn: number
  user: PublicUser
}
export type SessionItem = {
  id: string
  deviceLabel: string | null
  createdAt: string
  expiresAt: string
  current: boolean
}
export type ApiError = {
  error: {
    code: string
    message: string
    requestId: string
    fields?: Record<string, string>
  }
}

export type ShopSyncStatus =
  'IDLE' | 'QUEUED' | 'RUNNING' | 'COMPLETE' | 'FAILED'
export type ConnectedShop = {
  id: string
  name: string
  currency: string
  provider: 'ETSY' | 'DEMO'
  status: 'ACTIVE' | 'NEEDS_REAUTH' | 'DISCONNECTED'
  lastSyncedAt: string | null
  scopes: string[]
  sync: { status: ShopSyncStatus; step: string | null; percent: number }
  counts: {
    listings: number
    orders: number
    ledgerEntries: number
    reviews: number
  }
}
export type ShopsResult = {
  shops: ConnectedShop[]
  etsy: boolean
  demo: boolean
  limit: number | null
}

export * from './keywords.js'

export * from './market.js'

export * from './optimizer.js'

export * from './profit.js'
export * from './assistant.js'
export * from './plans.js'
