import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { Redis } from 'ioredis'
import request from 'supertest'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { testEnv } from '../../../scripts/test-services.mjs'
import { hashPassword } from './tokens.js'

const base = 'http://127.0.0.1:3107'
const origin = 'http://localhost:5173'
const redisUrl = new URL('/10', testEnv.REDIS_URL).href
const pg = new PrismaClient({ datasourceUrl: testEnv.DATABASE_URL })
const redis = new Redis(redisUrl, { lazyConnect: true })
const api = request(base)
const pass = 'KeywordFixture123!'
const users: string[] = []
const privateTerm = 'botanical stationery ' + randomUUID().slice(0, 8)
let free: string, paid: string, other: string, paidId: string
let processApi: ChildProcess | undefined
let logs = ''
const headers = (token: string) => ({
  Origin: origin,
  Authorization: 'Bearer ' + token,
})
const path = '/api/v1/'
const get = (
  endpoint: string,
  token: string,
  query: Record<string, string> = {},
) =>
  api
    .get(path + endpoint)
    .set(headers(token))
    .query(query)
const post = (endpoint: string, token: string, data: unknown = {}) =>
  api
    .post(path + endpoint)
    .set(headers(token))
    .send(data)
async function make(plan: 'FREE' | 'GROWTH' | 'PRO') {
  const email = 'keyword-' + randomUUID() + '@example.test'
  const user = await pg.user.create({
    data: {
      email,
      passwordHash: await hashPassword(pass),
      emailVerifiedAt: new Date(),
      subscription: { create: { plan, status: 'active' } },
    },
  })
  users.push(user.id)
  const login = await api
    .post(path + 'auth/login')
    .set('Origin', origin)
    .send({ email, password: pass })
    .expect(200)
  return { id: user.id, token: login.body.data.accessToken as string }
}
const onlyHead = (response: request.Response) =>
  response.body.data.rows.map((row: { keyword: string }) => row.keyword)
beforeAll(async () => {
  await redis.connect()
  processApi = spawn(process.execPath, ['apps/api/dist/main.js'], {
    env: {
      ...process.env,
      ...testEnv,
      PORT: '3107',
      PUBLIC_ORIGIN: origin,
      REDIS_URL: redisUrl,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  processApi.stdout?.on('data', (line) => {
    logs += line
  })
  processApi.stderr?.on('data', (line) => {
    logs += line
  })
  for (let i = 0; i < 70; i++) {
    try {
      if ((await fetch(base + path + 'health/ready')).ok) break
    } catch {
      /* wait for startup */
    }
    if (i === 69) throw new Error('Keyword API did not start: ' + logs)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  free = (await make('FREE')).token
  const paying = await make('GROWTH')
  paid = paying.token
  paidId = paying.id
  other = (await make('PRO')).token
}, 15000)
afterAll(async () => {
  if (processApi?.exitCode === null && processApi.signalCode === null) {
    const stopped = new Promise((resolve) => processApi!.once('exit', resolve))
    processApi.kill('SIGTERM')
    await stopped
  }
  await pg.user.deleteMany({ where: { id: { in: users } } })
  await pg.$disconnect()
  await redis.quit()
}, 15000)

it('gates locked rows before sorting or filtering and enforces scoped details and CSV', async () => {
  const q = 'botanical stationery'
  const starter = await get('keywords/search', free, { q }).expect(200)
  expect(onlyHead(starter)).toEqual([q])
  expect(starter.body.data.locked).toBeGreaterThan(0)
  const sort = await get('keywords/search', free, {
    q,
    sort: 'score',
    order: 'asc',
    minScore: '100',
  }).expect(200)
  expect(onlyHead(sort).every((row: string) => row === q)).toBe(true)
  const rich = await get('keywords/search', paid, { q, sort: 'volume' }).expect(
    200,
  )
  const related = rich.body.data.rows.find(
    (row: { keyword: string }) => row.keyword !== q,
  )
  expect(related).toBeTruthy()
  await get('keywords/' + related.id, free).expect(403)
  await get('keywords/' + related.id, other).expect(403)
  await get('keywords/' + related.id, paid).expect(200)
  const head = starter.body.data.rows[0]
  expect(
    (await get('keywords/' + head.id, free).expect(200)).body.data.variations,
  ).toEqual([])
  await get('keywords/export', free, { q }).expect(403)
  const csv = await get('keywords/export', paid, { q, sort: 'volume' })
    .expect('Content-Type', /text\/csv/)
    .expect(200)
  expect(csv.text).toContain('Est. monthly searches')
  expect(csv.text).toContain(related.keyword)
  if (rich.body.data.nextCursor) {
    const next = await get('keywords/search', paid, {
      q,
      sort: 'volume',
      cursor: rich.body.data.nextCursor,
    }).expect(200)
    expect(
      next.body.data.rows.every(
        (row: { id: string }) =>
          !rich.body.data.rows.some(
            (previous: { id: string }) => previous.id === row.id,
          ),
      ),
    ).toBe(true)
    await get('keywords/search', other, {
      q,
      sort: 'volume',
      cursor: rich.body.data.nextCursor,
    }).expect(422)
  }
  await pg.subscription.update({
    where: { userId: paidId },
    data: { plan: 'FREE' },
  })
  await get('keywords/' + related.id, paid).expect(403)
  await pg.subscription.update({
    where: { userId: paidId },
    data: { plan: 'GROWTH' },
  })
}, 15000)

it('uses Redis and PostgreSQL cache without exposing private query terms as suggestions', async () => {
  const first = await get('keywords/search', paid, {
    q: privateTerm,
    country: 'GB',
    category: 'stationery',
  }).expect(200)
  const args = { q: privateTerm, country: 'GB', category: 'stationery' }
  const observed = first.body.data.rows[0].observedAt
  const keys = await redis.keys('test:*:keywords:search:*')
  const cacheValues = await Promise.all(
    keys.map(async (key) => ({ key, data: await redis.get(key) })),
  )
  const hit = cacheValues.find(
    ({ data }) => data && JSON.parse(data)[0]?.keyword === privateTerm,
  )
  expect(hit).toBeTruthy()
  await redis.del(hit!.key)
  const next = await get('keywords/search', paid, args).expect(200)
  expect(next.body.data.rows).toEqual(first.body.data.rows)
  expect(next.body.data.rows[0].observedAt).toBe(observed)
  expect(next.body.data.rows[0].averagePrice.currency).toBe('GBP')
  expect(await redis.get(hit!.key)).not.toBeNull()
  const suggestions = await get('keywords/suggest', other, {
    q: privateTerm.slice(0, -2),
    country: 'GB',
    category: 'stationery',
  }).expect(200)
  expect(suggestions.body.data).not.toContain(privateTerm)
  const observedWord = 'fixture-comparison-' + randomUUID().slice(0, 8)
  await pg.keyword.create({
    data: {
      provider: 'DEMO',
      normalized: observedWord,
      locale: 'GB:en',
      categoryKey: 'stationery',
      suggestible: true,
    },
  })
  try {
    const publicResults = await get('keywords/suggest', other, {
      q: observedWord.slice(0, -2),
      country: 'GB',
      category: 'stationery',
    }).expect(200)
    expect(publicResults.body.data).toContain(observedWord)
  } finally {
    await pg.keyword.deleteMany({
      where: { provider: 'DEMO', normalized: observedWord, locale: 'GB:en' },
    })
  }
}, 15000)

it('owns library writes, moves and tracks keywords, reruns searches and scopes listing gaps', async () => {
  const q = 'silver necklace'
  const found = await get('keywords/search', paid, {
    q,
    category: 'jewelry',
  }).expect(200)
  const keywordId = found.body.data.rows[0].id
  const folder = (
    await post('keyword-folders', paid, { name: 'Collection' }).expect(201)
  ).body.data.id
  const list = (
    await post('keyword-lists', paid, {
      name: 'Candidates',
      folderId: folder,
    }).expect(201)
  ).body.data.id
  const destination = (
    await post('keyword-lists', paid, { name: 'Shortlist' }).expect(201)
  ).body.data.id
  await post('keyword-lists/' + list + '/items', paid, { keywordId }).expect(
    204,
  )
  await post('keyword-lists/' + list + '/items', other, { keywordId }).expect(
    403,
  )
  const importReply = await post('keyword-lists/' + list + '/bulk', paid, {
    keywords: [' Pearl Earrings ', 'pearl earrings'],
  }).expect(201)
  expect(importReply.body.data.added).toBe(1)
  await post('keyword-lists/' + list + '/move', paid, {
    keywordId,
    destination,
  }).expect(204)
  await api
    .patch(path + 'keyword-folders/' + folder)
    .set(headers(paid))
    .send({ name: 'Winter collection' })
    .expect(200)
  await api
    .delete(path + 'keyword-folders/' + folder)
    .set(headers(paid))
    .expect(204)
  await api
    .put(path + 'keywords/' + keywordId + '/tracking')
    .set(headers(paid))
    .send({ enabled: true })
    .expect(204)
  const saved = (
    await post('saved-keyword-searches', paid, {
      name: 'Jewelry',
      parameters: { q, category: 'jewelry' },
    }).expect(201)
  ).body.data.id
  await get('saved-keyword-searches/' + saved, other).expect(404)
  expect(
    (await get('saved-keyword-searches/' + saved, paid).expect(200)).body.data
      .parameters.q,
  ).toBe(q)
  const library = await get('keyword-library', paid).expect(200)
  expect(
    library.body.data.lists.find((x: { id: string }) => x.id === list),
  ).toMatchObject({ folderId: null, items: [{ keyword: 'pearl earrings' }] })
  expect(
    library.body.data.lists.find((x: { id: string }) => x.id === destination)
      .items,
  ).toMatchObject([{ id: keywordId, keyword: q }])
  expect(library.body.data.tracked).toMatchObject([
    { id: keywordId, keyword: q },
  ])
  expect(
    (await get('keyword-library', other).expect(200)).body.data.lists,
  ).toEqual([])
  const shop = await pg.shop.create({
    data: {
      userId: paidId,
      provider: 'DEMO',
      externalId: 'research-fixture',
      name: 'Fixture',
      currency: 'USD',
    },
  })
  const listing = await pg.listing.create({
    data: {
      userId: paidId,
      shopId: shop.id,
      externalId: '1',
      title: 'Minimal pendant',
      tags: ['handmade'],
      currency: 'USD',
      priceMinor: 2000n,
      syncedAt: new Date(),
    },
  })
  const gap = { shopId: shop.id, listingId: listing.id }
  await get('keywords/' + keywordId + '/gap', other, gap).expect(404)
  expect(
    (await get('keywords/' + keywordId + '/gap', paid, gap).expect(200)).body
      .data.missing,
  ).toContain(q)
  await api
    .delete(path + 'keyword-lists/' + destination + '/items/' + keywordId)
    .set(headers(paid))
    .expect(204)
}, 15000)

it('measures demo search p95 under 400 ms', async () => {
  const profile = await make('FREE')
  const elapsed: number[] = []
  for (let i = 0; i < 24; i++) {
    const q =
      'ceramic research ' + (i < 12 ? i : i % 12) + ' ' + privateTerm.slice(-6)
    const started = performance.now()
    await get('keywords/search', profile.token, { q }).expect(200)
    elapsed.push(performance.now() - started)
  }
  elapsed.sort((a, b) => a - b)
  const p95 = elapsed[Math.ceil(0.95 * elapsed.length) - 1]
  console.log(
    'Demo keyword search p95 across 24 cold and warm requests: ' +
      p95.toFixed(1) +
      ' ms',
  )
  expect(p95).toBeLessThan(400)
}, 20000)
