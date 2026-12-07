import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { PrismaClient } from '@prisma/client'
import type { MarketProduct, MarketShopSummary } from '@sellerscope/shared'
import request from 'supertest'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { testEnv } from '../../../scripts/test-services.mjs'
import { hashPassword } from './tokens.js'

const base = 'http://127.0.0.1:3109'
const origin = 'http://localhost:5173'
const api = request(base)
const db = new PrismaClient({ datasourceUrl: testEnv.DATABASE_URL })
const fixtures: string[] = []
const credentials = 'MarketTest123!'
const apiPath = '/api/v1/'
const auth = (token: string) => ({
  Origin: origin,
  Authorization: 'Bearer ' + token,
})
const get = (path: string, token: string, query: Record<string, string> = {}) =>
  api
    .get(apiPath + path)
    .set(auth(token))
    .query(query)
const post = (path: string, token: string, body: unknown = {}) =>
  api
    .post(apiPath + path)
    .set(auth(token))
    .send(body)
type Actor = { id: string; token: string }
let free: Actor, starter: Actor, pro: Actor
let server: ChildProcess | undefined
let logs = ''
async function create(plan: 'FREE' | 'STARTER' | 'PRO') {
  const email = 'market-' + randomUUID() + '@example.test'
  const user = await db.user.create({
    data: {
      email,
      passwordHash: await hashPassword(credentials),
      emailVerifiedAt: new Date(),
      subscription: { create: { plan, status: 'active' } },
    },
  })
  fixtures.push(user.id)
  const signed = await api
    .post(apiPath + 'auth/login')
    .set('Origin', origin)
    .send({ email, password: credentials })
    .expect(200)
  return { id: user.id, token: signed.body.data.accessToken as string }
}
beforeAll(async () => {
  server = spawn(process.execPath, ['apps/api/dist/main.js'], {
    env: {
      ...process.env,
      ...testEnv,
      PORT: '3109',
      PUBLIC_ORIGIN: origin,
      REDIS_URL: new URL('/8', testEnv.REDIS_URL).href,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stdout?.on('data', (part) => {
    logs += part
  })
  server.stderr?.on('data', (part) => {
    logs += part
  })
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(base + apiPath + 'health/ready')).ok) break
    } catch {
      /* wait */
    }
    if (attempt === 79) throw Error('Market API did not start: ' + logs)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  free = await create('FREE')
  starter = await create('STARTER')
  pro = await create('PRO')
}, 15000)
afterAll(async () => {
  if (server?.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server!.once('exit', resolve))
    server.kill('SIGTERM')
    await stopped
  }
  if (fixtures.length)
    await db.user.deleteMany({ where: { id: { in: fixtures } } })
  await db.$disconnect()
}, 15000)

it('filters and sorts products, binds cursors to the search and withholds other Free rows', async () => {
  const filters = {
    q: 'ceramic mug',
    category: 'ceramics',
    kind: 'physical',
    minPrice: '20',
    maxPrice: '60',
    minShopAge: '9',
    minSales: '50',
    maxCompetition: '90',
    sort: 'price',
    order: 'asc',
  }
  const first = await get('products/search', pro.token, filters).expect(200)
  const page = first.body.data
  expect(page.rows).toHaveLength(25)
  expect(
    page.rows.every(
      (row: MarketProduct) =>
        row.title.includes('Ceramic Mug') &&
        row.kind === 'physical' &&
        row.sales! >= 50 &&
        row.price!.minor >= 2000 &&
        row.price!.minor <= 6000 &&
        row.competition! <= 90 &&
        Date.parse(row.shopCreatedAt!) < Date.now() - 9 * 30.4375 * 86400000,
    ),
  ).toBe(true)
  const amounts = page.rows.map((row: MarketProduct) => row.price!.minor)
  expect(amounts).toEqual([...amounts].sort((a, b) => a - b))
  const second = await get('products/search', pro.token, {
    ...filters,
    cursor: page.nextCursor,
  }).expect(200)
  expect(
    second.body.data.rows.some((row: MarketProduct) =>
      page.rows.some((previous: MarketProduct) => previous.id === row.id),
    ),
  ).toBe(false)
  await get('products/search', starter.token, {
    ...filters,
    cursor: page.nextCursor,
  }).expect(422)
  await get('products/search', pro.token, {
    ...filters,
    cursor: page.nextCursor,
    order: 'desc',
  }).expect(422)
  const initial = await get('products/search', free.token, {
    q: 'ceramic mug',
    category: 'ceramics',
  }).expect(200)
  expect(initial.body.data.rows).toHaveLength(1)
  expect(initial.body.data.locked).toBeGreaterThan(80)
  expect(initial.body.data.nextCursor).toBeNull()
  const head = initial.body.data.rows[0].id
  const narrowed = await get('products/search', free.token, {
    ...filters,
    order: 'desc',
  }).expect(200)
  expect(
    narrowed.body.data.rows.every((row: MarketProduct) => row.id === head),
  ).toBe(true)
  const locked = page.rows.find((row: MarketProduct) => row.id !== head)
  await get('products/' + locked.id, free.token).expect(403)
}, 20000)

it('opens listing history and similar results, compares four, and keeps research libraries private', async () => {
  const found = await get('products/search', pro.token, {
    q: 'stationery',
  }).expect(200)
  const products = found.body.data.rows as MarketProduct[]
  const [main] = products
  const detail = (await get('products/' + main.id, pro.token).expect(200)).body
    .data
  expect(detail.history).toHaveLength(12)
  expect(
    detail.similar.every(
      (row: MarketProduct) =>
        row.id !== main.id && row.category === main.category,
    ),
  ).toBe(true)
  expect(detail.tags.length).toBeGreaterThan(0)
  const ids = products.slice(0, 4).map((row) => row.id)
  expect(
    (
      await get('products/compare', pro.token, { ids: ids.join(',') }).expect(
        200,
      )
    ).body.data.map((row: MarketProduct) => row.id),
  ).toEqual(ids)
  await get('products/compare', pro.token, {
    ids: products
      .slice(0, 5)
      .map((row) => row.id)
      .join(','),
  }).expect(422)
  const list = (
    await post('product-lists', pro.token, {
      name: 'Possible products',
    }).expect(201)
  ).body.data.id
  await post('product-lists/' + list + '/items', pro.token, {
    productId: main.id,
  }).expect(204)
  await post('market/watch/' + main.shopId, pro.token).expect(204)
  await post('market/watch/' + main.shopId, pro.token).expect(204)
  const library = (await get('market/library', pro.token).expect(200)).body.data
  expect(library.lists[0].items).toEqual([{ id: main.id, title: main.title }])
  expect(library.watch).toHaveLength(1)
  expect(
    (await get('market/library', starter.token).expect(200)).body.data,
  ).toEqual({ lists: [], watch: [] })
  await api
    .delete(apiPath + 'product-lists/' + list)
    .set(auth(starter.token))
    .expect(404)
}, 15000)

it('finds shops by niche and name, gates performance to Pro and scopes opportunities to owned shops', async () => {
  const selected = (
    await get('market-shops/search', pro.token, {
      q: 'stationery',
      mode: 'niche',
    }).expect(200)
  ).body.data.rows[0] as MarketShopSummary
  const shopName = (
    await get('market-shops/search', pro.token, { q: selected.name }).expect(
      200,
    )
  ).body.data.rows[0]
  expect(shopName.id).toBe(selected.id)
  const analyzed = (
    await get('market-shops/' + selected.id, pro.token).expect(200)
  ).body.data
  expect(analyzed.performance.history).toHaveLength(12)
  expect(analyzed.top.length).toBeGreaterThan(0)
  expect(analyzed.recent.length).toBeGreaterThan(0)
  expect(
    analyzed.reviewsHistory.every(
      (point: { sales: number | null }) => point.sales === null,
    ),
  ).toBe(true)
  await get('market-shops/search', starter.token, { q: selected.name }).expect(
    200,
  )
  expect(
    (await get('market-shops/' + selected.id, starter.token).expect(200)).body
      .data.performance,
  ).toEqual({ allowed: false, history: [] })
  await get(
    'market-shops/' + selected.id + '/performance',
    starter.token,
  ).expect(403)
  await get('market-shops/search', free.token, { q: selected.name }).expect(200)
  expect(
    (await get('market-shops/' + selected.id, free.token).expect(200)).body
      .data,
  ).toMatchObject({ recentLocked: true, recent: [] })
  const owned = await db.shop.create({
    data: {
      userId: pro.id,
      provider: 'DEMO',
      externalId: 'market-fixture',
      name: 'Stationery seller',
      currency: 'USD',
    },
  })
  await db.listing.create({
    data: {
      userId: pro.id,
      shopId: owned.id,
      externalId: '1',
      title: 'Handmade botanical stationery',
      tags: ['notecards', 'stationery'],
      currency: 'USD',
      priceMinor: 1600n,
      syncedAt: new Date(),
    },
  })
  await get('products/opportunities', starter.token, {
    shopId: owned.id,
  }).expect(404)
  const niches = (
    await get('products/opportunities', pro.token, { shopId: owned.id }).expect(
      200,
    )
  ).body.data
  expect(niches[0]).toMatchObject({
    category: 'stationery',
    growth: expect.any(Number),
    competition: expect.any(Number),
  })
}, 15000)
