import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const defaults = parseEnv(
  readFileSync(new URL('../.env.example', import.meta.url), 'utf8'),
)

export const testEnv = {
  ...defaults,
  NODE_ENV: 'test',
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? defaults.DATABASE_URL,
  REDIS_URL: process.env.TEST_REDIS_URL ?? defaults.REDIS_URL,
}

export const browserRedisUrl = new URL('/13', testEnv.REDIS_URL).href
