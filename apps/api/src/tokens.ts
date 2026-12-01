import { createHash, randomBytes } from 'node:crypto'
import { hash } from 'argon2'
import type { CookieOptions, Request } from 'express'
import type { Config } from './config.js'

export const accessSeconds = 15 * 60
export const refreshSeconds = 30 * 24 * 60 * 60
export const refreshName = 'sellerscope_refresh'
export const oauthName = 'sellerscope_oauth'
export const newToken = () => randomBytes(32).toString('base64url')
export const tokenHash = (value: string) =>
  createHash('sha256').update(value).digest('hex')
export const hashPassword = (password: string) =>
  hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 })
export const validToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value)

export function readCookie(request: Request, name: string) {
  const found = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + '='))
  return found?.slice(name.length + 1) ?? ''
}

export function cookieOptions(
  config: Config,
  path = '/api/v1/auth',
): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.PUBLIC_ORIGIN.protocol === 'https:',
    path,
  }
}
