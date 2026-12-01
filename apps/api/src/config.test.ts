import { expect, it } from 'vitest'
import { readConfig } from './config.js'

const basic = {
  PUBLIC_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://localhost/database',
  REDIS_URL: 'redis://localhost',
  JWT_SECRET: 'development-only-' + 'a'.repeat(32),
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'accounts@example.test',
}

it('validates the required config and reports field names without values', () => {
  expect(readConfig(basic).PUBLIC_ORIGIN.origin).toBe('http://localhost:5173')
  expect(() => readConfig({ ...basic, DATABASE_URL: 'private-value' })).toThrow(
    'Invalid configuration: DATABASE_URL',
  )
})

it('requires TLS and a non-demo secret in production and pairs Google credentials', () => {
  expect(() => readConfig({ ...basic, NODE_ENV: 'production' })).toThrow(
    /PUBLIC_ORIGIN.*JWT_SECRET/,
  )
  expect(() => readConfig({ ...basic, GOOGLE_CLIENT_ID: 'partial' })).toThrow(
    /GOOGLE_CLIENT_ID/,
  )
  expect(() =>
    readConfig({ ...basic, GOOGLE_MOCK_ISSUER: 'https://example.test' }),
  ).toThrow(/GOOGLE_MOCK_ISSUER/)
})
