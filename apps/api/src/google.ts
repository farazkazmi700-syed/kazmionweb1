import { createHash } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { z } from 'zod'
import { emailSchema } from '@sellerscope/shared'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { problem } from './http.js'
import { Cache } from './infra.js'
import { newToken, tokenHash, validToken } from './tokens.js'

export const oauthLifetime = 600
const failure = () =>
  problem(
    401,
    'OAUTH_FAILED',
    'Google sign-in could not be completed. Try again.',
  )

@Injectable()
export class GoogleOAuth {
  private readonly endpoints
  private readonly keys
  private readonly callback: string

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly cache: Cache,
  ) {
    const mock = config.GOOGLE_MOCK_ISSUER
    this.endpoints = mock
      ? {
          issuer: mock,
          authorize: new URL('/authorize', mock).href,
          token: new URL('/token', mock).href,
          keys: new URL('/jwks', mock),
        }
      : {
          issuer: 'https://accounts.google.com',
          authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
          token: 'https://oauth2.googleapis.com/token',
          keys: new URL('https://www.googleapis.com/oauth2/v3/certs'),
        }
    this.keys = createRemoteJWKSet(this.endpoints.keys, {
      timeoutDuration: 5000,
    })
    this.callback = new URL(
      '/api/v1/auth/google/callback',
      config.PUBLIC_ORIGIN,
    ).href
  }

  get available() {
    return Boolean(this.config.GOOGLE_CLIENT_ID)
  }

  async begin() {
    if (!this.available)
      throw problem(
        503,
        'GOOGLE_UNAVAILABLE',
        'Google sign-in is unavailable. Use email to continue.',
      )
    const state = newToken()
    const binding = newToken()
    const verifier = newToken()
    const nonce = newToken()
    await this.cache.set(
      'auth:google:' + tokenHash(state),
      JSON.stringify({ binding: tokenHash(binding), verifier, nonce }),
      'EX',
      oauthLifetime,
    )
    const url = new URL(this.endpoints.authorize)
    url.search = new URLSearchParams({
      client_id: this.config.GOOGLE_CLIENT_ID!,
      redirect_uri: this.callback,
      response_type: 'code',
      scope: 'openid email',
      state,
      nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    }).toString()
    return { url: url.href, binding }
  }

  async complete(state: unknown, code: unknown, binding: string) {
    if (
      !this.available ||
      typeof state !== 'string' ||
      !validToken(state) ||
      !validToken(binding) ||
      typeof code !== 'string' ||
      code.length === 0 ||
      code.length > 2048
    )
      throw failure()
    const serialized = await this.cache.takeOAuth(
      'auth:google:' + tokenHash(state),
      tokenHash(binding),
    )
    if (!serialized) throw failure()
    const saved = z
      .object({ verifier: z.string(), nonce: z.string() })
      .parse(JSON.parse(serialized))
    try {
      const result = await fetch(this.endpoints.token, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(7000),
        body: new URLSearchParams({
          code,
          grant_type: 'authorization_code',
          redirect_uri: this.callback,
          client_id: this.config.GOOGLE_CLIENT_ID!,
          client_secret: this.config.GOOGLE_CLIENT_SECRET!,
          code_verifier: saved.verifier,
        }),
      })
      if (!result.ok) throw failure()
      const { id_token: idToken } = z
        .object({ id_token: z.string().max(8192) })
        .parse(await result.json())
      const { payload } = await jwtVerify(idToken, this.keys, {
        issuer: this.config.GOOGLE_MOCK_ISSUER
          ? this.endpoints.issuer
          : [this.endpoints.issuer, 'accounts.google.com'],
        audience: this.config.GOOGLE_CLIENT_ID,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'sub', 'iat'],
        maxTokenAge: '10m',
      })
      if (
        payload.nonce !== saved.nonce ||
        payload.email_verified !== true ||
        (payload.azp !== undefined &&
          payload.azp !== this.config.GOOGLE_CLIENT_ID) ||
        (Array.isArray(payload.aud) &&
          payload.aud.length > 1 &&
          payload.azp !== this.config.GOOGLE_CLIENT_ID)
      )
        throw failure()
      const email = emailSchema.parse(payload.email)
      const domain = email.split('@')[1]
      const authoritative =
        domain === 'gmail.com' ||
        (typeof payload.hd === 'string' && domain === payload.hd.toLowerCase())
      return {
        subject: z.string().min(1).max(255).parse(payload.sub),
        email,
        authoritative,
      }
    } catch {
      throw failure()
    }
  }
}
