import 'reflect-metadata'
import { randomBytes } from 'node:crypto'
import { expect, it } from 'vitest'
import { readConfig } from './config.js'
import { EtsyAuthorization, EtsyClient } from './etsy.js'
import { Cache } from './infra.js'

const config = {
  PUBLIC_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://localhost/test',
  REDIS_URL: 'redis://localhost',
  JWT_SECRET: randomBytes(32).toString('hex'),
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'accounts@example.test',
  ETSY_KEYSTRING: 'fixture-key',
  ETSY_SHARED_SECRET: 'fixture-secret',
  ETSY_TOKEN_KEY: '24'.repeat(32),
}

it('validates Etsy credential grouping and restricts the mock origin', () => {
  expect(() => readConfig({ ...config, ETSY_TOKEN_KEY: undefined })).toThrow(
    /ETSY_TOKEN_KEY/,
  )
  expect(() =>
    readConfig({
      ...config,
      NODE_ENV: 'test',
      ETSY_TEST_ORIGIN: 'https://example.test',
    }),
  ).toThrow(/ETSY_TEST_ORIGIN/)
})

it('encrypts Etsy tokens with fresh nonces and rejects tampering and wrong owners', () => {
  const settings = readConfig(config)
  const cache = new Cache(settings)
  try {
    const client = new EtsyClient(settings, cache)
    const credentials = {
      access: 'fixture-private-access',
      refresh: 'fixture-private-refresh',
    }
    const first = client.seal('owner-A', 'subject', credentials)
    expect(first).not.toEqual(client.seal('owner-A', 'subject', credentials))
    expect(first.includes(Buffer.from(credentials.access))).toBe(false)
    expect(client.open('owner-A', 'subject', client.keyId!, first)).toEqual(
      credentials,
    )
    expect(() =>
      client.open('owner-B', 'subject', client.keyId!, first),
    ).toThrow(EtsyAuthorization)
    first[12] ^= 1
    expect(() =>
      client.open('owner-A', 'subject', client.keyId!, first),
    ).toThrow(EtsyAuthorization)
  } finally {
    cache.onModuleDestroy()
  }
})
