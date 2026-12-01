import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { createServer } from 'node:http'
import { PrismaClient } from '@prisma/client'
import request from 'supertest'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { testEnv } from '../../../scripts/test-services.mjs'
import { hashPassword } from './tokens.js'

const browser = 'http://localhost:5173'
const base = 'http://127.0.0.1:3106'
const mock = 'http://127.0.0.1:4511'
const jwtCookie = 'sellerscope_refresh'
const etsyCookie = 'sellerscope_etsy'
const pass = 'ShopFixturePassword42!'
const fixtureId = String(Date.now()).slice(-10)
let subject = Number(fixtureId)
const fixtureEmail = 'etsy-' + fixtureId + '@example.test'
const created = Math.floor(Date.now() / 1000) - 86400
const profile = {
  shop_id: 8801,
  user_id: subject,
  shop_name: 'Birch Fixture',
  currency_code: 'USD',
  created_timestamp: created,
  review_average: 5,
  review_count: 1,
}
const money = { amount: 2100, divisor: 100, currency_code: 'USD' }
const db = new PrismaClient({ datasourceUrl: testEnv.DATABASE_URL })
const processes: ChildProcess[] = []
const users = new Set<string>()
const codes = new Map<string, string>()
let refreshes = 0
let failRefresh = false
let limitListings = true
let rateLimitedAt = 0
let retryObserved = false
let logs = ''
const app = request(base)
const env = {
  ...process.env,
  ...testEnv,
  PORT: '3106',
  PUBLIC_ORIGIN: browser,
  REDIS_URL: new URL('/12', testEnv.REDIS_URL).href,
  ETSY_TEST_ORIGIN: mock,
  ETSY_KEYSTRING: 'mock-key',
  ETSY_SHARED_SECRET: 'mock-secret',
  ETSY_TOKEN_KEY: '31'.repeat(32),
}

const mockEtsy = createServer(async (req, res) => {
  const url = new URL(req.url!, mock)
  const reply = (status: number, data: unknown) =>
    res
      .writeHead(status, { 'Content-Type': 'application/json' })
      .end(JSON.stringify(data))
  const list = (results: unknown[]) =>
    reply(200, { count: results.length, results })
  if (url.pathname === '/oauth/connect') {
    const challenge = url.searchParams.get('code_challenge')
    if (
      !challenge ||
      url.searchParams.get('code_challenge_method') !== 'S256' ||
      url.searchParams.get('scope') !==
        'shops_r listings_r transactions_r email_r'
    )
      return reply(400, {})
    const code = randomUUID()
    codes.set(code, challenge)
    const callback = new URL(url.searchParams.get('redirect_uri')!)
    callback.searchParams.set('code', code)
    callback.searchParams.set('state', url.searchParams.get('state')!)
    return res.writeHead(302, { Location: callback.href }).end()
  }
  if (url.pathname === '/v3/public/oauth/token') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const args = new URLSearchParams(Buffer.concat(chunks).toString())
    if (args.get('grant_type') === 'refresh_token') {
      refreshes++
      if (
        failRefresh ||
        !args.get('refresh_token')?.startsWith('fixture-refresh')
      )
        return reply(400, { error: 'invalid_grant' })
    } else {
      const code = args.get('code') ?? ''
      const expected = codes.get(code)
      codes.delete(code)
      const actual = createHash('sha256')
        .update(args.get('code_verifier') ?? '')
        .digest('base64url')
      if (
        expected !== actual ||
        args.get('redirect_uri') !== browser + '/api/v1/auth/etsy/callback'
      )
        return reply(400, { error: 'invalid_grant' })
    }
    return reply(200, {
      access_token: 'fixture-access-' + refreshes,
      refresh_token: 'fixture-refresh-' + refreshes,
      expires_in: 3600,
    })
  }
  if (
    req.headers['x-api-key'] !== 'mock-key:mock-secret' ||
    !req.headers.authorization?.startsWith('Bearer fixture-access-')
  )
    return reply(401, {})
  const path = url.pathname.replace('/v3/application', '')
  if (path === '/users/me')
    return reply(200, { user_id: subject, shop_id: profile.shop_id })
  if (path === '/users/' + subject)
    return reply(200, { user_id: subject, primary_email: fixtureEmail })
  if (path === '/users/' + subject + '/shops' || path === '/shops/8801')
    return reply(200, { ...profile, user_id: subject })
  if (path === '/shops/8801/listings') {
    if (limitListings) {
      limitListings = false
      rateLimitedAt = Date.now()
      res.setHeader('Retry-After', '1')
      return reply(429, {})
    }
    if (Date.now() - rateLimitedAt >= 950) retryObserved = true
    return list(
      url.searchParams.get('state') === 'active'
        ? [
            {
              listing_id: 1,
              shop_id: 8801,
              title: 'Fixture card',
              tags: ['card'],
              price: money,
            },
          ]
        : [],
    )
  }
  if (path === '/shops/8801/receipts')
    return list([
      {
        receipt_id: 2,
        created_timestamp: created,
        is_paid: true,
        grandtotal: money,
        buyer_email: 'unnecessary@example.test',
        transactions: [
          { transaction_id: 3, listing_id: 1, quantity: 1, price: money },
        ],
      },
    ])
  if (path === '/shops/8801/payment-account/ledger-entries') {
    if (
      !url.searchParams.get('min_created') ||
      !url.searchParams.get('max_created')
    )
      return reply(400, {})
    return list([
      {
        entry_id: 4,
        amount: -125,
        currency: 'USD',
        ledger_type: 'transaction_fee',
        reference_id: '2',
        reference_type: 'receipt',
        created_timestamp: created,
      },
    ])
  }
  if (path === '/shops/8801/reviews')
    return list([
      { listing_id: 1, shop_id: 8801, rating: 5, created_timestamp: created },
    ])
  reply(404, {})
})

const headers = (token: string) => ({
  Origin: browser,
  Authorization: 'Bearer ' + token,
})
function cookie(
  response: { headers: Record<string, string | string[]> },
  name: string,
) {
  const values = response.headers['set-cookie'] ?? []
  const match = (typeof values === 'string' ? [values] : values).find((value) =>
    value.startsWith(name + '='),
  )
  expect(match).toBeTruthy()
  return match!.split(';')[0]
}
const settle = async (read: () => Promise<boolean>, ms = 30_000) => {
  const until = Date.now() + ms
  do {
    if (await read()) return
    await new Promise((resolve) => setTimeout(resolve, 150))
  } while (Date.now() < until)
  throw new Error('Shop test timed out. ' + logs.slice(-2500))
}
const login = async (email: string) => {
  const response = await app
    .post('/api/v1/auth/login')
    .set('Origin', browser)
    .send({ email, password: pass })
    .expect(200)
  return {
    token: response.body.data.accessToken as string,
    cookie: cookie(response, jwtCookie),
  }
}
async function authorize(url: string) {
  const response = await fetch(url, { redirect: 'manual' })
  expect(response.status).toBe(302)
  return new URL(response.headers.get('location')!)
}
async function fixtureUser() {
  const email = 'shop-' + randomUUID() + '@example.test'
  const user = await db.user.create({
    data: {
      email,
      passwordHash: await hashPassword(pass),
      emailVerifiedAt: new Date(),
    },
  })
  users.add(user.id)
  return user
}

beforeAll(async () => {
  await new Promise<void>((resolve) =>
    mockEtsy.listen(4511, '127.0.0.1', resolve),
  )
  for (const entry of ['apps/api/dist/main.js', 'apps/worker/dist/main.js']) {
    const child = spawn(process.execPath, [entry], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    processes.push(child)
    child.stdout?.on('data', (part) => {
      logs += part
    })
    child.stderr?.on('data', (part) => {
      logs += part
    })
  }
  await settle(async () => {
    try {
      return (
        (await fetch(base + '/api/v1/health/ready')).ok &&
        logs.includes('SellerScope worker ready')
      )
    } catch {
      return false
    }
  }, 10_000)
}, 15_000)

afterAll(async () => {
  await Promise.all(
    processes.map((child) =>
      child.exitCode === null && child.signalCode === null
        ? new Promise((resolve) => {
            child.once('exit', resolve)
            child.kill('SIGTERM')
          })
        : Promise.resolve(),
    ),
  )
  await new Promise<void>((resolve) => mockEtsy.close(() => resolve()))
  const ids = [...users]
  if (ids.length) {
    await db.shop.deleteMany({ where: { userId: { in: ids } } })
    await db.user.deleteMany({ where: { id: { in: ids } } })
  }
  await db.$disconnect()
}, 15_000)

it('checks PKCE/state, resumes after 429, isolates shop records, rotates credentials and disconnects', async () => {
  const owner = await fixtureUser()
  const stranger = await fixtureUser()
  const session = await login(owner.email)
  const other = await login(stranger.email)
  const begin = () =>
    app
      .post('/api/v1/shops/connect/etsy')
      .set(headers(session.token))
      .expect(201)
  const occupied = await db.shop.create({
    data: {
      userId: owner.id,
      provider: 'DEMO',
      externalId: 'occupied-slot',
      name: 'Occupied slot',
      currency: 'USD',
    },
  })
  const overflow = await begin()
  const overflowTarget = await authorize(overflow.body.data.authorizeUrl)
  const rejected = await app
    .get(overflowTarget.pathname + overflowTarget.search)
    .set('Cookie', cookie(overflow, etsyCookie) + '; ' + session.cookie)
    .expect(303)
  expect(rejected.headers.location).toContain('SHOP_LIMIT')
  await db.shop.delete({ where: { id: occupied.id } })
  await new Promise((resolve) => setTimeout(resolve, 800))
  const initial = await begin()
  const target = await authorize(initial.body.data.authorizeUrl)
  const callback = (url: URL, binding: string, csrf: string) =>
    app
      .get(url.pathname + url.search)
      .set('Cookie', binding + '; ' + csrf)
      .expect(303)
  const binding = cookie(initial, etsyCookie)
  const wrong = new URL(target)
  wrong.searchParams.set('state', 'x'.repeat(43))
  expect(
    (await callback(wrong, binding, session.cookie)).headers.location,
  ).toContain('ETSY_STATE')
  const swapped = await begin()
  const swappedTarget = await authorize(swapped.body.data.authorizeUrl)
  expect(
    (await callback(swappedTarget, cookie(swapped, etsyCookie), other.cookie))
      .headers.location,
  ).toContain('ETSY_STATE')
  expect(
    (await callback(target, binding, session.cookie)).headers.location,
  ).toMatch(/^\/app\/shops\?connected=/)
  expect(
    (await callback(target, binding, session.cookie)).headers.location,
  ).toContain('ETSY_STATE')
  const shop = await db.shop.findFirstOrThrow({ where: { userId: owner.id } })
  const path = '/api/v1/shops/' + shop.id
  await app.get(path).set(headers(other.token)).expect(404)
  await app
    .post(path + '/sync')
    .set(headers(other.token))
    .expect(404)
  await app
    .post(path + '/disconnect')
    .set(headers(other.token))
    .send({ deleteData: true })
    .expect(404)
  const ownerShops = await app
    .get('/api/v1/shops')
    .set(headers(session.token))
    .expect(200)
  expect(ownerShops.body.data.limit).toBe(1)
  await app
    .post('/api/v1/shops/connect/demo')
    .set(headers(session.token))
    .expect(409)
  await settle(
    async () =>
      (await db.shop.findUnique({ where: { id: shop.id } }))?.syncStatus ===
      'COMPLETE',
  )
  expect(retryObserved).toBe(true)
  let summary = await app.get(path).set(headers(session.token)).expect(200)
  expect(summary.body.data.counts).toEqual({
    listings: 1,
    orders: 1,
    ledgerEntries: 1,
    reviews: 1,
  })
  expect(JSON.stringify(summary.body)).not.toMatch(
    /fixture-access|fixture-refresh|unnecessary@example/,
  )
  const account = await db.account.findFirstOrThrow({
    where: { userId: owner.id, provider: 'ETSY' },
  })
  expect(
    Buffer.from(account.sealedCredentials!).includes(
      Buffer.from('fixture-access'),
    ),
  ).toBe(false)
  await app
    .post(path + '/sync')
    .set(headers(session.token))
    .expect(429)
  const expire = async () => {
    await db.account.update({
      where: { id: account.id },
      data: { expiresAt: new Date(0) },
    })
    await db.shop.update({
      where: { id: shop.id },
      data: { syncRequestedAt: new Date(0) },
    })
  }
  await expire()
  await app
    .post(path + '/sync')
    .set(headers(session.token))
    .expect(202)
  await settle(
    async () =>
      (await db.shop.findUnique({ where: { id: shop.id } }))?.syncStatus ===
      'COMPLETE',
  )
  expect(refreshes).toBe(1)
  expect(await db.orderItem.count({ where: { userId: owner.id } })).toBe(1)
  failRefresh = true
  await expire()
  await app
    .post(path + '/sync')
    .set(headers(session.token))
    .expect(202)
  await settle(
    async () =>
      (await db.shop.findUnique({ where: { id: shop.id } }))?.status ===
      'NEEDS_REAUTH',
  )
  expect(
    (await db.account.findUnique({ where: { id: account.id } }))
      ?.sealedCredentials,
  ).toBeNull()
  await app
    .post(path + '/disconnect')
    .set(headers(session.token))
    .send({ deleteData: false })
    .expect(204)
  summary = await app.get(path).set(headers(session.token)).expect(200)
  expect(summary.body.data.status).toBe('DISCONNECTED')
  expect(summary.body.data.counts.orders).toBe(1)
  const startAgain = await app.get('/api/v1/auth/etsy').expect(303)
  const linkedTarget = await authorize(startAgain.headers.location)
  const linked = await app
    .get(linkedTarget.pathname + linkedTarget.search)
    .set('Cookie', cookie(startAgain, etsyCookie))
    .expect(303)
  expect(linked.headers.location).toBe('/app/shops')
  expect((await db.shop.findUnique({ where: { id: shop.id } }))?.status).toBe(
    'DISCONNECTED',
  )
  await app
    .post(path + '/disconnect')
    .set(headers(session.token))
    .send({ deleteData: true })
    .expect(204)
  expect(await db.order.count({ where: { userId: owner.id } })).toBe(0)
}, 45_000)

it('signs in through Etsy and rejects email-only linking to an unrelated SellerScope account', async () => {
  subject++
  const collision = await db.user.create({ data: { email: fixtureEmail } })
  users.add(collision.id)
  const start = async () => {
    const response = await app.get('/api/v1/auth/etsy').expect(303)
    const target = await authorize(response.headers.location)
    return app
      .get(target.pathname + target.search)
      .set('Cookie', cookie(response, etsyCookie))
      .expect(303)
  }
  expect((await start()).headers.location).toContain('ETSY_EMAIL_EXISTS')
  await db.user.delete({ where: { id: collision.id } })
  await new Promise((resolve) => setTimeout(resolve, 1200))
  failRefresh = false
  const signed = await start()
  expect(signed.headers.location).toMatch(/^\/app\/shops\?connected=/)
  const user = await db.user.findUniqueOrThrow({
    where: { email: fixtureEmail },
  })
  users.add(user.id)
  expect(user.passwordHash).toBeNull()
  const session = await app
    .post('/api/v1/auth/refresh')
    .set({ Origin: browser, Cookie: cookie(signed, jwtCookie) })
    .expect(200)
  expect(session.body.data.user.id).toBe(user.id)
  await settle(
    async () =>
      (await db.shop.findFirst({ where: { userId: user.id } }))?.syncStatus ===
      'COMPLETE',
  )
}, 30_000)
