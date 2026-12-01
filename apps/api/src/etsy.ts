import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { Inject, Injectable } from '@nestjs/common'
import { z } from 'zod'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { Cache } from './infra.js'
import { newToken } from './tokens.js'

export const etsyScopes = [
  'shops_r',
  'listings_r',
  'transactions_r',
  'email_r',
] as const
export const etsyId = z.number().int().positive().transform(String)
export const currency = z.string().regex(/^[A-Z]{3}$/)
export const timestamp = z
  .number()
  .int()
  .nonnegative()
  .max(4_102_444_800)
  .transform((value) => new Date(value * 1000))
export const profileSchema = z.object({
  shop_id: etsyId,
  user_id: etsyId,
  shop_name: z.string().min(1).max(255),
  currency_code: currency,
  created_timestamp: timestamp.optional(),
  review_count: z.number().int().nonnegative().optional(),
  review_average: z.number().min(0).max(5).optional(),
})
const tokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().int().positive().max(86400),
  scope: z.string().optional(),
})
const sealedSchema = z.object({
  access: z.string().min(1),
  refresh: z.string().min(1),
})
export type Credentials = z.infer<typeof sealedSchema>
const limiter = `
local paused = redis.call('PTTL', KEYS[2])
if paused > 0 then return -paused end
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local bucket = redis.call('HMGET', KEYS[1], 'tokens', 'at')
local tokens = math.min(5, (tonumber(bucket[1]) or 5) + math.max(0, now - (tonumber(bucket[2]) or now)) * 0.005)
if tokens < 1 then return math.ceil((1 - tokens) / 0.005) end
redis.call('HSET', KEYS[1], 'tokens', tokens - 1, 'at', now)
redis.call('PEXPIRE', KEYS[1], 2000)
return 0
`
const pauseLimiter = `
if redis.call('PTTL', KEYS[1]) < tonumber(ARGV[1]) then
  redis.call('PSETEX', KEYS[1], ARGV[1], '1')
end
return 1
`

export class EtsyRetry extends Error {
  constructor(readonly delayMs: number) {
    super('Etsy temporarily rate limited the application')
  }
}
export class EtsyAuthorization extends Error {}
export class EtsyUnavailable extends Error {}
export class EtsyNotFound extends Error {}

@Injectable()
export class EtsyClient {
  readonly keyId?: string
  readonly callback: string
  private readonly key?: Buffer
  private readonly bucketKey: string
  private readonly apiOrigin: string
  private readonly authorizeOrigin: string
  private readonly tokenOrigin: string

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly cache: Cache,
  ) {
    this.key = config.ETSY_TOKEN_KEY
      ? Buffer.from(config.ETSY_TOKEN_KEY, 'hex')
      : undefined
    this.keyId = this.key && this.digest(this.key).slice(0, 16)
    this.bucketKey =
      'etsy:rate:' + this.digest(config.ETSY_KEYSTRING ?? 'demo').slice(0, 20)
    this.apiOrigin = config.ETSY_TEST_ORIGIN ?? 'https://api.etsy.com'
    this.authorizeOrigin = config.ETSY_TEST_ORIGIN ?? 'https://www.etsy.com'
    this.tokenOrigin = config.ETSY_TEST_ORIGIN ?? 'https://api.etsy.com'
    this.callback = new URL(
      '/api/v1/auth/etsy/callback',
      config.PUBLIC_ORIGIN,
    ).href
  }

  get available() {
    return Boolean(
      this.key && this.config.ETSY_KEYSTRING && this.config.ETSY_SHARED_SECRET,
    )
  }

  private digest(value: string | Buffer) {
    return createHash('sha256').update(value).digest('hex')
  }

  begin(state: string) {
    const verifier = newToken()
    const authorize = new URL('/oauth/connect', this.authorizeOrigin)
    authorize.search = new URLSearchParams({
      response_type: 'code',
      redirect_uri: this.callback,
      scope: etsyScopes.join(' '),
      client_id: this.config.ETSY_KEYSTRING!,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString()
    return { authorizeUrl: authorize.href, verifier }
  }

  private async request(url: URL, options: RequestInit, tokenRequest = false) {
    const deadline = Date.now() + 2_000
    for (;;) {
      const next = Number(
        await this.cache.eval(
          limiter,
          2,
          this.bucketKey,
          this.bucketKey + ':paused',
        ),
      )
      if (next === 0) break
      if (next < 0 || Date.now() + next > deadline)
        throw new EtsyRetry(Math.abs(next))
      await wait(next)
    }
    let response: Response
    try {
      response = await fetch(url, {
        ...options,
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      })
    } catch {
      throw new EtsyUnavailable()
    }
    if (response.status === 429) {
      const header = response.headers.get('retry-after')
      const seconds =
        header && /^\d+$/.test(header)
          ? Number(header)
          : header
            ? (Date.parse(header) - Date.now()) / 1000
            : NaN
      const delay = Math.max(
        1_000,
        Math.min(
          86_400_000,
          Number.isFinite(seconds) ? seconds * 1000 : 30_000,
        ),
      )
      await this.cache.eval(
        pauseLimiter,
        1,
        this.bucketKey + ':paused',
        Math.ceil(delay),
      )
      throw new EtsyRetry(delay)
    }
    if (
      response.status === 401 ||
      response.status === 403 ||
      (tokenRequest && response.status === 400)
    )
      throw new EtsyAuthorization()
    if (response.status === 404) throw new EtsyNotFound()
    if (!response.ok) throw new EtsyUnavailable()
    return response.json() as Promise<unknown>
  }

  private async token(fields: Record<string, string>) {
    const token = tokenResponse.parse(
      await this.request(
        new URL('/v3/public/oauth/token', this.tokenOrigin),
        {
          method: 'POST',
          body: new URLSearchParams({
            client_id: this.config.ETSY_KEYSTRING!,
            ...fields,
          }),
        },
        true,
      ),
    )
    return {
      credentials: { access: token.access_token, refresh: token.refresh_token },
      expiresAt: new Date(Date.now() + token.expires_in * 1000),
      scopes: token.scope?.split(/[ ,]+/).filter(Boolean),
    }
  }

  exchange(code: string, verifier: string) {
    return this.token({
      grant_type: 'authorization_code',
      redirect_uri: this.callback,
      code,
      code_verifier: verifier,
    })
  }

  refresh(refresh: string) {
    return this.token({ grant_type: 'refresh_token', refresh_token: refresh })
  }

  read(path: string, access?: string, query?: URLSearchParams) {
    const url = new URL('/v3/application' + path, this.apiOrigin)
    if (query) url.search = query.toString()
    return this.request(url, {
      headers: {
        'x-api-key':
          this.config.ETSY_KEYSTRING + ':' + this.config.ETSY_SHARED_SECRET,
        ...(access ? { Authorization: 'Bearer ' + access } : {}),
      },
    })
  }

  async identity(access: string) {
    return z
      .object({
        user_id: etsyId,
        shop_id: z
          .number()
          .int()
          .nonnegative()
          .transform((value) => (value ? String(value) : null))
          .nullish(),
      })
      .parse(await this.read('/users/me', access))
  }

  async email(subject: string, access: string) {
    const user = z
      .object({ user_id: etsyId, primary_email: z.email().max(254) })
      .parse(await this.read('/users/' + subject, access))
    if (user.user_id !== subject) throw new EtsyAuthorization()
    return user.primary_email.toLowerCase()
  }

  async ownedShop(subject: string, access: string) {
    const shop = profileSchema.parse(
      await this.read('/users/' + subject + '/shops', access),
    )
    if (shop.user_id !== subject) throw new EtsyAuthorization()
    return shop
  }

  seal(owner: string, subject: string, tokens: Credentials) {
    if (!this.key) throw new EtsyAuthorization()
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.key, iv)
    cipher.setAAD(Buffer.from(JSON.stringify(['etsy', owner, subject])))
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(tokens)),
      cipher.final(),
    ])
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext])
  }

  open(
    owner: string,
    subject: string,
    keyId: string | null,
    envelope: Uint8Array | null,
  ) {
    if (!this.key || keyId !== this.keyId || !envelope || envelope.length < 29)
      throw new EtsyAuthorization()
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key,
        envelope.subarray(0, 12),
      )
      decipher.setAAD(Buffer.from(JSON.stringify(['etsy', owner, subject])))
      decipher.setAuthTag(envelope.subarray(12, 28))
      return sealedSchema.parse(
        JSON.parse(
          Buffer.concat([
            decipher.update(envelope.subarray(28)),
            decipher.final(),
          ]).toString('utf8'),
        ),
      )
    } catch {
      throw new EtsyAuthorization()
    }
  }
}
