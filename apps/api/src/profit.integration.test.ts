import 'reflect-metadata'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import request from 'supertest'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { testEnv } from '../../../scripts/test-services.mjs'
import { hashPassword } from './tokens.js'
import { utcDay } from './keyword-estimates.js'
import { readConfig } from './config.js'
import { Database } from './infra.js'
import { PodProvider } from './pod-provider.js'
import { PodService } from './pod.service.js'

const base = 'http://127.0.0.1:3113'
const origin = 'http://localhost:5173'
const api = request(base)
const path = '/api/v1/profit/'
const db = new PrismaClient({ datasourceUrl: testEnv.DATABASE_URL })
const ownerIds: string[] = []
const today = utcDay().toISOString().slice(0, 10)
const older = new Date(utcDay().valueOf() - 15 * 86_400_000)
let server: ChildProcess | undefined
let logs = ''
let pro: { id: string; token: string }
let outsider: { id: string; token: string }
let shopId: string
let listingId: string
const headers = (token: string) => ({
  Origin: origin,
  Authorization: 'Bearer ' + token,
})

async function actor(plan: 'FREE' | 'PRO') {
  const email = 'profit-' + randomUUID() + '@example.test'
  const password = 'ProfitFixture123!'
  const { id } = await db.user.create({
    data: {
      email,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
      subscription: { create: { plan, status: 'active' } },
    },
  })
  ownerIds.push(id)
  const logged = await api
    .post('/api/v1/auth/login')
    .set('Origin', origin)
    .send({ email, password })
    .expect(200)
  return { id, token: logged.body.data.accessToken as string }
}

beforeAll(async () => {
  server = spawn(process.execPath, ['apps/api/dist/main.js'], {
    env: { ...process.env, ...testEnv, PORT: '3113', PUBLIC_ORIGIN: origin },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (const stream of [server.stdout, server.stderr])
    stream?.on('data', (part) => {
      logs += part
    })
  for (let tries = 0; tries < 80; tries++) {
    if (
      await fetch(base + '/api/v1/health/ready')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break
    if (tries === 79) throw Error('Profit API did not start: ' + logs)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  pro = await actor('PRO')
  outsider = await actor('FREE')
  shopId = (
    await db.shop.create({
      data: {
        userId: pro.id,
        provider: 'DEMO',
        externalId: 'profit-fixture',
        name: 'Profit fixture',
        currency: 'USD',
      },
    })
  ).id
  const key = { userId: pro.id, shopId }
  listingId = (
    await db.listing.create({
      data: {
        ...key,
        externalId: 'fixture-item',
        title: 'Botanical stationery set',
        currency: 'USD',
        tags: [],
        priceMinor: 1600n,
        syncedAt: new Date(),
      },
    })
  ).id
  await db.order.create({
    data: {
      ...key,
      externalId: 'receipt1',
      currency: 'USD',
      saleEligible: true,
      orderedAt: utcDay(),
      netRevenueMinor: 3200n,
      items: {
        create: {
          externalId: 'tx1',
          listingRef: 'fixture-item',
          quantity: 2,
          amountMinor: 3200n,
        },
      },
    },
  })
  await db.order.create({
    data: {
      ...key,
      externalId: 'prior',
      currency: 'USD',
      saleEligible: true,
      orderedAt: older,
      netRevenueMinor: 1200n,
    },
  })
  await db.shopLedgerEntry.createMany({
    data: [
      {
        ...key,
        externalId: 'fee',
        referenceType: 'receipt',
        referenceId: 'receipt1',
        kind: 'transaction_fee',
        amountMinor: -155n,
        currency: 'USD',
        postedAt: utcDay(),
      },
      {
        ...key,
        externalId: 'credit',
        referenceType: 'receipt',
        referenceId: 'receipt1',
        kind: 'listing_credit',
        amountMinor: 25n,
        currency: 'USD',
        postedAt: utcDay(),
      },
      {
        ...key,
        externalId: 'ads',
        referenceType: 'listing',
        referenceId: 'fixture-item',
        kind: 'etsy_ads',
        amountMinor: -250n,
        currency: 'USD',
        postedAt: utcDay(),
      },
      {
        ...key,
        externalId: 'ship',
        referenceType: 'transaction',
        referenceId: 'tx1',
        kind: 'shipping_label',
        amountMinor: -320n,
        currency: 'USD',
        postedAt: utcDay(),
      },
    ],
  })
}, 15000)

afterAll(async () => {
  if (server?.exitCode === null && server.signalCode === null) {
    const exited = new Promise((resolve) => server!.once('exit', resolve))
    server.kill('SIGTERM')
    await exited
  }
  await db.user.deleteMany({ where: { id: { in: ownerIds } } })
  await db.$disconnect()
}, 15000)

it('keeps unknown costs visible, rejects foreign shops and rolls back an entire bad cost CSV', async () => {
  const filters = { shopId, from: today, to: today }
  const initial = await api
    .get(path + 'summary')
    .query(filters)
    .set(headers(pro.token))
    .expect(200)
  expect(initial.body.data.totals).toMatchObject({
    revenue: '3200',
    fees: '130',
    ads: '250',
    shipping: '320',
    knownBalance: '2500',
    profit: null,
  })
  expect(initial.body.data.missingCosts).toBe(1)
  await api
    .get(path + 'summary')
    .query(filters)
    .set(headers(outsider.token))
    .expect(404)
  const csv = (rows: string) =>
    api
      .post(path + 'costs/upload')
      .query({ shopId })
      .set(headers(pro.token))
      .attach(
        'file',
        Buffer.from('listing_id,currency,unit_cost,effective_on\r\n' + rows),
        'cost.csv',
      )
  await csv(
    `"${listingId}",USD,20.00,${today}\r\n${randomUUID()},USD,10.00,${today}\r\n`,
  ).expect(422)
  expect(await db.listingCost.count({ where: { listingId } })).toBe(0)
  await csv(`"${listingId}",USD,20.00,${today}\r\n`).expect(200)
  const report = await api
    .get(path + 'summary')
    .query(filters)
    .set(headers(pro.token))
    .expect(200)
  expect(report.body.data.totals).toMatchObject({
    cogs: '4000',
    totalCosts: '4700',
    profit: '-1500',
  })
  expect(report.body.data.products[0]).toMatchObject({
    title: 'Botanical stationery set',
    profit: '-1500',
    ads: '250',
  })
  expect(report.body.data.orders[0]).toMatchObject({
    profit: '-1250',
    ads: '0',
  })
  expect(report.body.data.unallocated.ads).toBe('250')
  const ads = await api
    .get(path + 'ads')
    .query(filters)
    .set(headers(pro.token))
    .expect(200)
  expect(ads.body.data).toMatchObject({
    spend: '250',
    attributedRevenue: null,
    roas: null,
    products: [{ id: listingId, spend: '250' }],
  })
  const exportResponse = await api
    .get(path + 'export')
    .query(filters)
    .set(headers(pro.token))
    .expect(200)
  expect(exportResponse.text).toContain('"-1250"')
})

it('enforces all plan windows and gated export after upgrade or downgrade', async () => {
  const query = { shopId, from: older.toISOString().slice(0, 10), to: today }
  await api
    .get(path + 'summary')
    .query(query)
    .set(headers(pro.token))
    .expect(200)
  for (const [plan, days] of [
    ['FREE', 7],
    ['STARTER', 90],
    ['GROWTH', 365],
    ['PRO', null],
  ] as const) {
    await db.subscription.update({ where: { userId: pro.id }, data: { plan } })
    const summary = await api
      .get(path + 'summary')
      .query({ shopId })
      .set(headers(pro.token))
      .expect(200)
    expect(summary.body.data.earliest).toBe(
      days
        ? new Date(utcDay().valueOf() - (days - 1) * 86_400_000)
            .toISOString()
            .slice(0, 10)
        : null,
    )
    await api
      .get(path + 'export')
      .query({ shopId })
      .set(headers(pro.token))
      .expect(plan === 'FREE' || plan === 'STARTER' ? 403 : 200)
    if (plan === 'FREE')
      await api
        .get(path + 'summary')
        .query(query)
        .set(headers(pro.token))
        .expect(403)
  }
})

it('imports fulfilled POD charges once, keeps credentials sealed and isolates connection mutations', async () => {
  const config = readConfig({ ...testEnv, POD_TOKEN_KEY: '1'.repeat(64) })
  const database = new Database(config)
  const service = new PodService(config, database, new PodProvider())
  const token = 'fixture-printify-secret'
  const realFetch = globalThis.fetch.bind(globalThis)
  const upstream = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = new URL(String(input))
      if (
        url.origin !== 'https://api.printify.com' &&
        url.origin !== 'https://api.printful.com'
      )
        return realFetch(input, init)
      expect(init?.headers).toMatchObject({ Authorization: 'Bearer ' + token })
      if (url.pathname === '/v1/shops.json') return Response.json([{ id: 25 }])
      if (url.pathname === '/v1/shops/25/orders.json')
        return Response.json({
          current_page: 1,
          last_page: 1,
          data: [
            {
              id: 'fulfillment-1',
              status: 'fulfilled',
              metadata: { shop_order_id: 'receipt1' },
              line_items: [{ quantity: 2, cost: 500 }],
              total_shipping: 250,
              total_tax: 100,
            },
            { id: 'cancelled', status: 'canceled' },
          ],
        })
      if (url.pathname === '/store')
        return Response.json({ result: { id: 64 } })
      if (url.pathname === '/orders')
        return Response.json({
          paging: { offset: 0, limit: 30, total: 1 },
          result: [
            {
              id: 21,
              status: 'fulfilled',
              external_id: 'no-corresponding-etsy-order',
              items: [{ quantity: 1 }],
              costs: { currency: 'USD', total: '12.20', shipping: '3.20' },
            },
          ],
        })
      throw Error('Unexpected official fixture URL: ' + url.pathname)
    })
  const query = { shopId, from: today, to: today }
  try {
    const connection = await service.connect(pro.id, {
      shopId,
      vendor: 'PRINTIFY',
      store: '25',
      currency: 'USD',
      token,
    })
    expect(
      await database.podConnection.findUnique({ where: { id: connection.id } }),
    ).toMatchObject({ secret: expect.not.stringContaining(token) })
    await expect(service.sync(outsider.id, connection.id)).rejects.toThrow(
      'unavailable',
    )
    await expect(service.sync(pro.id, connection.id)).resolves.toEqual({
      imported: 1,
      unmatched: 0,
      hasMore: false,
    })
    await service.sync(pro.id, connection.id)
    const report = await api
      .get(path + 'summary')
      .query(query)
      .set(headers(pro.token))
      .expect(200)
    expect(report.body.data.totals).toMatchObject({
      cogs: '1100',
      shipping: '570',
      profit: '1150',
    })
    expect(
      await db.podCharge.count({ where: { connectionId: connection.id } }),
    ).toBe(1)
    await service.disconnect(pro.id, connection.id)
    await expect(service.sync(pro.id, connection.id)).rejects.toThrow(
      'unavailable',
    )
    expect(
      await db.podCharge.count({ where: { connectionId: connection.id } }),
    ).toBe(1)
    const printful = await service.connect(pro.id, {
      shopId,
      vendor: 'PRINTFUL',
      store: '64',
      currency: 'USD',
      token,
    })
    await expect(service.sync(pro.id, printful.id)).resolves.toEqual({
      imported: 0,
      unmatched: 1,
      hasMore: false,
    })
    await api
      .post('/api/v1/shops/' + shopId + '/disconnect')
      .set(headers(pro.token))
      .send({ deleteData: false })
      .expect(204)
    expect(
      (await db.podConnection.findUnique({ where: { id: printful.id } }))
        ?.secret,
    ).toBeNull()
    expect(
      await db.podCharge.count({ where: { connectionId: connection.id } }),
    ).toBe(1)
  } finally {
    upstream.mockRestore()
    await database.$disconnect()
  }
})
