import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { PrismaClient } from '@prisma/client'
import Stripe from 'stripe'
import request from 'supertest'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { testEnv } from '../../../scripts/test-services.mjs'
import { hashPassword } from './tokens.js'

const origin = 'http://localhost:5173'
const api = request('http://127.0.0.1:3120')
const prefix = '/api/v1'
const db = new PrismaClient({ datasourceUrl: testEnv.DATABASE_URL })
const secret = 'whsec_' + randomUUID().replaceAll('-', '')
const stripe = new Stripe('sk_test_fixture')
const password = 'BillingFixture119!'
const priceIds = {
  STARTER: { month: 'price_StarterMonth', year: 'price_StarterYear' },
  GROWTH: { month: 'price_GrowthMonth', year: 'price_GrowthYear' },
  PRO: { month: 'price_ProMonth', year: 'price_ProYear' },
}
const calls: {
  path: string
  key: string | undefined
  data: URLSearchParams
}[] = []
const users: string[] = []
let currentPrice: string = priceIds.GROWTH.year
let status = 'active'
let reads = 0
const provider = createServer(async (req, res) => {
  const path = req.url?.split('?')[0] ?? ''
  const finish = (body: unknown, code = 200) =>
    res
      .writeHead(code, { 'Content-Type': 'application/json' })
      .end(JSON.stringify(body))
  const body: Buffer[] = []
  for await (const chunk of req) body.push(chunk as Buffer)
  calls.push({
    path,
    key: String(req.headers['idempotency-key'] ?? '') || undefined,
    data: new URLSearchParams(Buffer.concat(body).toString()),
  })
  if (path.startsWith('/v1/prices/')) {
    const yearly = path.endsWith('Year')
    return finish({
      id: path.split('/').at(-1),
      active: true,
      unit_amount: yearly ? 10000 : 1000,
      currency: 'usd',
      recurring: { interval: yearly ? 'year' : 'month', interval_count: 1 },
    })
  }
  if (path === '/v1/customers') return finish({ id: 'cus_fixture' })
  if (path === '/v1/checkout/sessions')
    return finish({
      id: 'cs_test_fixture',
      url: 'https://checkout.stripe.com/c/pay/cs_test_fixture',
    })
  if (path === '/v1/billing_portal/sessions')
    return finish({ url: 'https://billing.stripe.com/p/session/fixture' })
  if (path === '/v1/subscriptions')
    return finish({ data: [{ status }], has_more: false })
  if (path === '/v1/subscriptions/sub_fixture') {
    reads++
    return finish({
      id: 'sub_fixture',
      customer: 'cus_fixture',
      status,
      items: {
        data: [
          { price: { id: currentPrice }, current_period_end: 1_900_000_000 },
        ],
      },
    })
  }
  return finish({ error: { message: 'Unknown fixture' } }, 404)
})
type Actor = {
  id: string
  email: string
  headers: { Origin: string; Authorization: string }
}
let seller: Actor
let admin: Actor
let privateUser: Actor
let server: ChildProcess | undefined

async function actor(role: 'USER' | 'ADMIN'): Promise<Actor> {
  const email = 'billing-' + randomUUID() + '@example.test'
  const { id } = await db.user.create({
    data: {
      email,
      role,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    },
  })
  users.push(id)
  const logged = await api
    .post(prefix + '/auth/login')
    .set('Origin', origin)
    .send({ email, password })
    .expect(200)
  return {
    id,
    email,
    headers: {
      Origin: origin,
      Authorization: 'Bearer ' + logged.body.data.accessToken,
    },
  }
}

beforeAll(async () => {
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve))
  const address = provider.address()
  if (!address || typeof address === 'string')
    throw new Error('Stripe fixture missing')
  server = spawn(process.execPath, ['apps/api/dist/main.js'], {
    env: {
      ...process.env,
      ...testEnv,
      PORT: '3120',
      PUBLIC_ORIGIN: origin,
      REDIS_URL: new URL('/9', testEnv.REDIS_URL).href,
      STRIPE_SECRET_KEY: 'sk_test_fixture',
      STRIPE_WEBHOOK_SECRET: secret,
      STRIPE_PRICE_IDS: JSON.stringify(priceIds),
      STRIPE_TEST_ORIGIN: 'http://127.0.0.1:' + address.port,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let logs = ''
  server.stderr?.on('data', (chunk) => {
    logs += chunk
  })
  for (let i = 0; i < 120; i++) {
    if (
      await fetch('http://127.0.0.1:3120/api/v1/health/ready').then(
        (res) => res.ok,
        () => false,
      )
    )
      break
    if (i === 119) throw new Error('Billing API not ready: ' + logs)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  ;[seller, admin, privateUser] = await Promise.all([
    actor('USER'),
    actor('ADMIN'),
    actor('USER'),
  ])
}, 25_000)

afterAll(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exit = new Promise<void>((resolve) =>
      server!.once('exit', () => resolve()),
    )
    server.kill('SIGTERM')
    await exit
  }
  await new Promise<void>((resolve) => provider.close(() => resolve()))
  await db.user.deleteMany({ where: { id: { in: users } } })
  await db.$disconnect()
}, 15_000)

const usage = (user: Actor) =>
  api
    .get(prefix + '/billing/usage')
    .set(user.headers)
    .expect(200)
function webhook(
  type: string,
  id = 'evt_' + randomUUID(),
  customer = 'cus_fixture',
  sign = secret,
) {
  const object = type.startsWith('customer.subscription.')
    ? { id: 'sub_fixture', customer }
    : { id: 'cs_test_fixture', customer, subscription: 'sub_fixture' }
  const payload = JSON.stringify({
    id,
    livemode: false,
    type,
    data: { object },
  })
  return api
    .post(prefix + '/billing/webhook')
    .set(
      'Stripe-Signature',
      stripe.webhooks.generateTestHeaderString({ payload, secret: sign }),
    )
    .type('json')
    .send(payload)
}

it('checks configured offers, retries one checkout, and applies signed current subscription state once', async () => {
  const catalog = await api.get(prefix + '/billing/catalog').expect(200)
  expect(catalog.body.data.offers).toHaveLength(6)
  expect(catalog.body.data.offers).toContainEqual({
    plan: 'GROWTH',
    interval: 'year',
    amountMinor: 10000,
    currency: 'USD',
  })
  const offer = { plan: 'GROWTH', interval: 'year' }
  for (let i = 0; i < 2; i++)
    expect(
      (
        await api
          .post(prefix + '/billing/checkout')
          .set(seller.headers)
          .send(offer)
          .expect(201)
      ).body.data.url,
    ).toContain('checkout.stripe.com')
  const checkout = calls.filter((call) => call.path === '/v1/checkout/sessions')
  expect(checkout).toHaveLength(2)
  expect(checkout[0]?.key).toBeTruthy()
  expect(checkout[0]?.key).toBe(checkout[1]?.key)
  expect(checkout[0]?.data.get('line_items[0][price]')).toBe(
    priceIds.GROWTH.year,
  )
  await api
    .post(prefix + '/billing/checkout')
    .set(seller.headers)
    .send({ ...offer, plan: 'PRO' })
    .expect(409)
  expect((await usage(seller)).body.data.plan).toBe('FREE')
  await webhook(
    'checkout.session.completed',
    undefined,
    undefined,
    'whsec_other',
  ).expect(400)
  await webhook('checkout.session.completed', undefined, 'cus_foreign').expect(
    204,
  )
  const id = 'evt_' + randomUUID()
  await webhook('checkout.session.completed', id).expect(204)
  await webhook('checkout.session.completed', id).expect(204)
  expect(reads).toBe(1)
  expect((await usage(seller)).body.data).toMatchObject({
    plan: 'GROWTH',
    hasSubscription: true,
  })
  await api
    .post(prefix + '/billing/portal')
    .set(seller.headers)
    .expect(201)
  await api
    .post(prefix + '/billing/checkout')
    .set(seller.headers)
    .send(offer)
    .expect(409)
  await api
    .post(prefix + '/account/settings/delete')
    .set(seller.headers)
    .send({ email: seller.email, confirm: 'DELETE' })
    .expect(409)
  status = 'past_due'
  await webhook('invoice.payment_failed').expect(204)
  expect((await usage(seller)).body.data.billingStatus).toBe('past_due')
  currentPrice = priceIds.STARTER.month
  status = 'active'
  await webhook('customer.subscription.updated').expect(204)
  expect((await usage(seller)).body.data).toMatchObject({ plan: 'STARTER' })
  status = 'canceled'
  await webhook('customer.subscription.deleted').expect(204)
  await webhook('checkout.session.completed').expect(204)
  expect((await usage(seller)).body.data).toMatchObject({
    plan: 'FREE',
    hasSubscription: false,
    billingStatus: 'canceled',
  })
  status = 'active'
  await api
    .post(prefix + '/billing/checkout')
    .set(seller.headers)
    .send(offer)
    .expect(409)
})

it('applies audited admin overrides and feature flags while keeping account export and deletion owner-scoped', async () => {
  await api
    .get(prefix + '/admin/operations')
    .set(seller.headers)
    .expect(403)
  await api
    .get(prefix + '/admin/users')
    .set(admin.headers)
    .query({ q: privateUser.email })
    .expect(200)
  await api
    .patch(prefix + '/admin/users/' + privateUser.id + '/plan')
    .set(admin.headers)
    .send({ plan: 'PRO' })
    .expect(204)
  expect((await usage(privateUser)).body.data.plan).toBe('PRO')
  const shop = (
    await api
      .post(prefix + '/shops/connect/demo')
      .set(privateUser.headers)
      .expect(202)
  ).body.data
  await api
    .get(prefix + '/profit/export')
    .set(privateUser.headers)
    .query({ shopId: shop.id })
    .expect(200)
  expect((await usage(privateUser)).body.data.exports).toBe(1)
  await api
    .patch(prefix + '/admin/users/' + privateUser.id + '/plan')
    .set(admin.headers)
    .send({ plan: null })
    .expect(204)
  expect((await usage(privateUser)).body.data.plan).toBe('FREE')
  expect(await db.shop.count({ where: { userId: privateUser.id } })).toBe(1)
  await api
    .patch(prefix + '/admin/flags/paid_checkout')
    .set(admin.headers)
    .send({ enabled: false })
    .expect(204)
  expect(
    (await api.get(prefix + '/billing/catalog').expect(200)).body.data
      .checkoutEnabled,
  ).toBe(false)
  await api
    .patch(prefix + '/admin/flags/paid_checkout')
    .set(admin.headers)
    .send({ enabled: true })
    .expect(204)
  expect(
    (
      await api
        .get(prefix + '/admin/audit')
        .set(admin.headers)
        .expect(200)
    ).body.data.filter(
      (entry: { actorId: string | null }) => entry.actorId === admin.id,
    ),
  ).toHaveLength(4)
  await api
    .patch(prefix + '/account/settings')
    .set(privateUser.headers)
    .send({ displayName: 'Private fixture', watchEmailEnabled: false })
    .expect(200)
  const exported = await api
    .post(prefix + '/account/settings/export')
    .set(privateUser.headers)
    .expect(200)
  expect(exported.body.account).toMatchObject({
    email: privateUser.email,
    displayName: 'Private fixture',
    watchEmailEnabled: false,
  })
  expect(exported.body.account).not.toHaveProperty('passwordHash')
  expect(exported.body.account.sessions[0]).not.toHaveProperty('refreshHash')
  await api
    .post(prefix + '/account/settings/delete')
    .set(privateUser.headers)
    .send({ email: seller.email, confirm: 'DELETE' })
    .expect(422)
  await db.session.updateMany({
    where: { userId: privateUser.id },
    data: { createdAt: new Date(Date.now() - 11 * 60_000) },
  })
  await api
    .post(prefix + '/account/settings/delete')
    .set(privateUser.headers)
    .send({ email: privateUser.email, confirm: 'DELETE' })
    .expect(403)
  await db.session.updateMany({
    where: { userId: privateUser.id },
    data: { createdAt: new Date() },
  })
  await api
    .post(prefix + '/account/settings/delete')
    .set(privateUser.headers)
    .send({ email: privateUser.email, confirm: 'DELETE' })
    .expect(204)
  expect(await db.user.findUnique({ where: { id: privateUser.id } })).toBeNull()
  expect(await db.shop.count({ where: { userId: privateUser.id } })).toBe(0)
  expect(
    await db.adminAuditLog.count({ where: { subjectId: privateUser.id } }),
  ).toBe(0)
  await api
    .get(prefix + '/account')
    .set(privateUser.headers)
    .expect(401)
})
