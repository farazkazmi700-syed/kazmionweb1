import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { PrismaClient } from '@prisma/client'
import request from 'supertest'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { testEnv } from '../../../scripts/test-services.mjs'
import { readConfig } from './config.js'
import { Cache, Database, Mailer } from './infra.js'
import { EtsyClient } from './etsy.js'
import { KeywordProvider } from './keyword-provider.js'
import { KeywordsService } from './keywords.service.js'
import { MarketProvider } from './market-provider.js'
import { MarketService } from './market.service.js'
import { hashPassword } from './tokens.js'
import { utcDay } from './keyword-estimates.js'
import { WatchService } from './watch.service.js'
import { OptimizerService } from './optimizer.service.js'

const base = 'http://127.0.0.1:3112'
const origin = 'http://localhost:5173'
const env = {
  ...testEnv,
  PORT: '3112',
  PUBLIC_ORIGIN: origin,
  REDIS_URL: new URL('/7', testEnv.REDIS_URL).href,
}
const api = request(base)
const prefix = '/api/v1/'
const db = new PrismaClient({ datasourceUrl: testEnv.DATABASE_URL })
const users: string[] = []
const password = 'OptimizerTest123!'
type Actor = { id: string; token: string; email: string }
let pro: Actor, free: Actor
let server: ChildProcess | undefined
let logs = ''
const headers = (token: string) => ({
  Origin: origin,
  Authorization: 'Bearer ' + token,
})

async function create(plan: 'PRO' | 'FREE') {
  const email = 'phase5-' + randomUUID() + '@example.test'
  const { id } = await db.user.create({
    data: {
      email,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
      subscription: { create: { plan, status: 'active' } },
    },
  })
  users.push(id)
  const logged = await api
    .post(prefix + 'auth/login')
    .set('Origin', origin)
    .send({ email, password })
    .expect(200)
  return { id, email, token: logged.body.data.accessToken as string }
}
beforeAll(async () => {
  server = spawn(process.execPath, ['apps/api/dist/main.js'], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stdout?.on('data', (value) => {
    logs += value
  })
  server.stderr?.on('data', (value) => {
    logs += value
  })
  for (let retry = 0; retry < 80; retry++) {
    try {
      if ((await fetch(base + prefix + 'health/ready')).ok) break
    } catch {
      /* Wait for Nest to start. */
    }
    if (retry === 79) throw new Error('Optimizer API did not start: ' + logs)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  pro = await create('PRO')
  free = await create('FREE')
}, 15000)
afterAll(async () => {
  if (server?.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server!.once('exit', resolve))
    server.kill('SIGTERM')
    await stopped
  }
  await db.user.deleteMany({ where: { id: { in: users } } })
  await db.$disconnect()
}, 15000)

it('analyzes owner-scoped listings and demo references, and rejects arbitrary URLs', async () => {
  const shop = await db.shop.create({
    data: {
      userId: pro.id,
      provider: 'DEMO',
      externalId: 'optimizer-shop',
      name: 'Sample shop',
      currency: 'USD',
    },
  })
  const listing = await db.listing.create({
    data: {
      userId: pro.id,
      shopId: shop.id,
      externalId: '123',
      title: 'Ceramic Mug with Painted Handle',
      tags: ['ceramic mug'],
      description: 'A ceramic mug with a painted handle.',
      imageCount: 4,
      priceMinor: 1800,
      currency: 'USD',
      syncedAt: new Date(),
    },
  })
  const path = prefix + 'optimizer/analyze'
  const owned = { kind: 'owned', id: listing.id, keyword: 'ceramic mug' }
  const response = await api
    .post(path)
    .set(headers(pro.token))
    .send(owned)
    .expect(200)
  expect(response.body.data).toMatchObject({
    source: 'OWNED',
    keyword: 'ceramic mug',
    draft: { imageCount: 4 },
    scores: { title: { score: 100 } },
  })
  await api.post(path).set(headers(free.token)).send(owned).expect(404)
  await api
    .post(path)
    .set(headers(pro.token))
    .send({
      kind: 'public',
      reference: 'https://www.etsy.com.example.test/listing/123',
    })
    .expect(422)
  const demo = await api
    .post(path)
    .set(headers(free.token))
    .send({ kind: 'public', reference: 'demo-1' })
    .expect(200)
  expect(demo.body.data).toMatchObject({
    source: 'DEMO',
    draft: { imageCount: 2 },
  })
  expect(demo.body.data.suggestions.length).toBeGreaterThan(0)
}, 15000)

it('serializes credit reservations, replays successful keys and enforces the weekly budget', async () => {
  const path = prefix + 'optimizer/rewrite'
  const rewrite = {
    requestKey: randomUUID(),
    title: 'Handmade ceramic mug',
    keyword: 'ceramic mug',
  }
  const initial = await api
    .post(path)
    .set(headers(free.token))
    .send(rewrite)
    .expect(200)
  const replay = await api
    .post(path)
    .set(headers(free.token))
    .send(rewrite)
    .expect(200)
  expect(initial.body.data.variants).toHaveLength(3)
  expect(replay.body).toEqual(initial.body)
  await api
    .post(path)
    .set(headers(free.token))
    .send({ ...rewrite, title: 'Different mug' })
    .expect(409)
  const remaining = await api
    .get(prefix + 'optimizer/credits')
    .set(headers(free.token))
    .expect(200)
  expect(remaining.body.data.remaining).toBe(2)
  const concurrent = await Promise.all(
    Array.from({ length: 3 }, () =>
      api
        .post(path)
        .set(headers(free.token))
        .send({ ...rewrite, requestKey: randomUUID() }),
    ),
  )
  expect(concurrent.map(({ status }) => status).sort()).toEqual([200, 200, 429])
  const exhausted = await api
    .get(prefix + 'optimizer/credits')
    .set(headers(free.token))
    .expect(200)
  expect(exhausted.body.data.remaining).toBe(0)
})

it('sends only the title and focus to OpenAI and releases the reservation if the provider fails', async () => {
  const config = readConfig({
    ...env,
    SELLERSCOPE_OPENAI_API_KEY: 'fixture-key',
  })
  const database = new Database(config)
  const keywords = { plan: async () => 'PRO' as const } as KeywordsService
  const optimizer = new OptimizerService(
    config,
    database,
    keywords,
    {} as MarketProvider,
  )
  const variants = [
    {
      title: 'Ceramic Mug | Painted Handle',
      rationale: 'Puts the focus first.',
    },
    {
      title: 'Painted Handle Ceramic Mug',
      rationale: 'Leads with the detail.',
    },
    {
      title: 'Ceramic Mug with a Painted Handle',
      rationale: 'Reads as a natural phrase.',
    },
  ]
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        output: [
          {
            content: [
              { type: 'output_text', text: JSON.stringify({ variants }) },
            ],
          },
        ],
      }),
    )
  const rewrite = {
    requestKey: randomUUID(),
    title: 'Painted handle mug',
    keyword: 'ceramic mug',
  }
  try {
    await expect(optimizer.rewrite(pro.id, rewrite)).rejects.toThrow(
      'Title generation is unavailable',
    )
    expect((await optimizer.credits(pro.id)).remaining).toBe(75)
    await expect(optimizer.rewrite(pro.id, rewrite)).resolves.toEqual({
      source: 'OPENAI',
      variants,
    })
    const [url, options] = fetchMock.mock.calls[1]
    expect(url).toBe('https://api.openai.com/v1/responses')
    const payload = JSON.parse(String(options?.body))
    expect(payload).toMatchObject({
      store: false,
      text: { format: { strict: true } },
    })
    expect(JSON.parse(payload.input)).toEqual({
      title: rewrite.title,
      keyword: rewrite.keyword,
    })
    expect((await optimizer.credits(pro.id)).remaining).toBe(74)
    const retry = { ...rewrite, requestKey: randomUUID() }
    const save = database.optimizerCreditUse.update.bind(
      database.optimizerCreditUse,
    )
    vi.spyOn(database.optimizerCreditUse, 'update').mockImplementationOnce(
      async (args) => {
        await save(args)
        throw new Error('Commit acknowledgement was lost')
      },
    )
    fetchMock.mockResolvedValueOnce(
      Response.json({
        output: [
          {
            content: [
              { type: 'output_text', text: JSON.stringify({ variants }) },
            ],
          },
        ],
      }),
    )
    await expect(optimizer.rewrite(pro.id, retry)).rejects.toThrow(
      'Title generation is unavailable',
    )
    await expect(optimizer.rewrite(pro.id, retry)).resolves.toEqual({
      source: 'OPENAI',
      variants,
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect((await optimizer.credits(pro.id)).remaining).toBe(73)
  } finally {
    fetchMock.mockRestore()
    await database.$disconnect()
  }
})

it('persists demo changes once, scopes alerts and trend data, and applies all history windows', async () => {
  const search = await api
    .get(prefix + 'products/search')
    .set(headers(pro.token))
    .query({ q: 'ceramic mug' })
    .expect(200)
  const product = search.body.data.rows[0]
  const keywordSearch = await api
    .get(prefix + 'keywords/search')
    .set(headers(pro.token))
    .query({ q: 'ceramic mug' })
    .expect(200)
  const keyword = keywordSearch.body.data.rows[0]
  const shops = await api
    .get(prefix + 'market-shops/search')
    .set(headers(pro.token))
    .query({ q: 'ceramic', mode: 'niche' })
    .expect(200)
  const shop = shops.body.data.rows[0]
  const path = prefix + 'watch/items'
  const add = (kind: string, targetId: string) =>
    api.post(path).set(headers(pro.token)).send({ kind, targetId }).expect(201)
  const watched = (await add('PRODUCT', product.id)).body.data
  expect((await add('PRODUCT', product.id)).body.data.id).toBe(watched.id)
  const watchedKeyword = (await add('KEYWORD', keyword.id)).body.data
  const watchedShop = (await add('SHOP', shop.id)).body.data
  await api
    .patch(path + '/' + watched.id)
    .set(headers(free.token))
    .send({ inApp: false, email: true })
    .expect(404)
  await api
    .patch(path + '/' + watchedKeyword.id)
    .set(headers(pro.token))
    .send({ inApp: false, email: false })
    .expect(204)
  await api
    .delete(path + '/' + watched.id)
    .set(headers(free.token))
    .expect(404)
  const advance = () =>
    api
      .post(prefix + 'watch/demo/advance')
      .set(headers(pro.token))
      .expect(204)
  await Promise.all([advance(), advance()])
  await advance()
  const feed = () => api.get(prefix + 'watch/feed').set(headers(pro.token))
  const changes = (await feed().expect(200)).body.data
  expect(changes.days).toBe(30)
  expect(changes.summary.length).toBeGreaterThan(0)
  expect(changes.unread).toBeGreaterThan(0)
  const shopChanges = await db.watchChange.findMany({
    where: { watchId: watchedShop.id },
  })
  expect(shopChanges.some(({ type }) => type === 'NEW_LISTING')).toBe(true)
  const prices = (
    await feed()
      .query({ watchId: watched.id, type: 'PRICE_CHANGE' })
      .expect(200)
  ).body.data.events
  expect(prices.length).toBeGreaterThanOrEqual(2)
  expect(
    prices.every(
      (event: { watchId: string; type: string }) =>
        event.watchId === watched.id && event.type === 'PRICE_CHANGE',
    ),
  ).toBe(true)
  const keywordChanges = (
    await feed().query({ watchId: watchedKeyword.id }).expect(200)
  ).body.data.events
  expect(keywordChanges.length).toBeGreaterThan(0)
  expect(
    keywordChanges.every(
      (event: { type: string; notified: boolean }) =>
        event.type === 'DEMAND_CHANGE' && !event.notified,
    ),
  ).toBe(true)
  const persisted = await db.watchChange.findMany({ where: { userId: pro.id } })
  expect(
    new Set(
      persisted.map(({ watchId, eventKey, observedOn }) =>
        [watchId, eventKey, observedOn.toISOString()].join('/'),
      ),
    ).size,
  ).toBe(persisted.length)
  await api
    .post(prefix + 'watch/alerts/read')
    .set(headers(pro.token))
    .expect(204)
  const alerts = await api
    .get(prefix + 'watch/alerts')
    .set(headers(pro.token))
    .expect(200)
  expect(alerts.body.data.count).toBe(0)
  const trend = await api
    .get(path + '/' + watched.id + '/trend')
    .set(headers(pro.token))
    .expect(200)
  expect(trend.body.data.length).toBeGreaterThanOrEqual(3)
  const ownFree = await api
    .get(prefix + 'watch/feed')
    .set(headers(free.token))
    .query({ watchId: watched.id })
    .expect(200)
  expect(ownFree.body.data.events).toEqual([])
  await db.subscription.update({
    where: { userId: pro.id },
    data: { plan: 'STARTER' },
  })
  expect((await feed().expect(200)).body.data.days).toBe(7)
  await api
    .get(path + '/' + watched.id + '/trend')
    .set(headers(pro.token))
    .expect(403)
  await db.subscription.update({
    where: { userId: pro.id },
    data: { plan: 'FREE' },
  })
  const gated = (
    await feed()
      .query({ watchId: watched.id, type: 'PRICE_CHANGE' })
      .expect(200)
  ).body.data
  expect(gated.days).toBe(1)
  expect(gated.events).toHaveLength(1)
  expect(gated.events[0].observedOn).toBe(gated.asOf)
  await db.subscription.update({
    where: { userId: pro.id },
    data: { plan: 'PRO' },
  })
}, 30000)

it('sends one email digest per day to a verified owner with email enabled', async () => {
  const database = new Database(readConfig(env))
  const config = readConfig({
    ...env,
    NODE_ENV: 'production',
    PUBLIC_ORIGIN: 'https://sellerscope.example',
    JWT_SECRET: 'watch-test-fixture-not-for-deployment-000',
    DEMO_EMAIL: undefined,
    DEMO_PASSWORD: undefined,
  })
  const cache = new Cache(config)
  const client = new EtsyClient(config, cache)
  const keywordProvider = new KeywordProvider(client, cache)
  const keywords = new KeywordsService(database, cache, keywordProvider)
  const marketProvider = new MarketProvider(
    client,
    keywordProvider,
    cache,
    database,
  )
  const market = new MarketService(config, database, marketProvider, keywords)
  const mail = new Mailer(config)
  const send = vi.spyOn(mail, 'sendWatchDigest').mockResolvedValue()
  const watch = new WatchService(
    config,
    database,
    cache,
    marketProvider,
    market,
    keywords,
    mail,
  )
  const day = new Date(utcDay().valueOf() - 364 * 86_400_000)
  try {
    for (const [id, index] of [
      [pro.id, 1],
      [free.id, 2],
    ] as const) {
      const item = await db.marketWatch.create({
        data: {
          userId: id,
          kind: 'PRODUCT',
          targetId: 'demo-5000' + index,
          name: 'Digest fixture ' + index,
          email: index === 1,
        },
      })
      await db.watchChange.create({
        data: {
          userId: id,
          watchId: item.id,
          type: 'PRICE_CHANGE',
          eventKey: 'digest-fixture',
          title: item.name,
          observedOn: day,
          after: 'USD 2.00',
        },
      })
    }
    await Promise.all([watch.sendDigests(day), watch.sendDigests(day)])
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(pro.email, [
      expect.stringContaining('USD 2.00'),
    ])
    expect(
      await db.watchDigest.count({
        where: { day, userId: { in: [pro.id, free.id] }, status: 'SENT' },
      }),
    ).toBe(1)
  } finally {
    cache.onModuleDestroy()
    await database.$disconnect()
  }
}, 15000)

it('coalesces optimizer suggestions and keeps private focus phrases out of keyword reports', async () => {
  const config = readConfig(env)
  const database = new Database(config)
  const cache = new Cache(config)
  await cache.onModuleInit()
  const provider = new KeywordProvider(new EtsyClient(config, cache), cache)
  const observe = vi.spyOn(provider, 'observation')
  const keywords = new KeywordsService(database, cache, provider)
  const phrase = 'ceramic mug ' + randomUUID()
  try {
    const [first, second] = await Promise.all([
      keywords.optimizerTerms(phrase),
      keywords.optimizerTerms(phrase),
    ])
    expect(first).toEqual(second)
    expect(await keywords.optimizerTerms(phrase)).toEqual(first)
    expect(observe).toHaveBeenCalledTimes(1)
    expect(await db.keyword.count({ where: { normalized: phrase } })).toBe(0)
  } finally {
    cache.onModuleDestroy()
    await database.$disconnect()
  }
})

it('claims a bounded watch batch, shares public observations and reschedules missing targets', async () => {
  const config = readConfig(env)
  const database = new Database(config)
  const cache = new Cache(config)
  await cache.onModuleInit()
  const client = new EtsyClient(config, cache)
  const provider = new KeywordProvider(client, cache)
  const keywords = new KeywordsService(database, cache, provider)
  const market = new MarketProvider(client, provider, cache, database)
  const read = vi.spyOn(market, 'product')
  const mail = new Mailer(config)
  vi.spyOn(mail, 'sendWatchDigest').mockResolvedValue()
  const watch = new WatchService(
    config,
    database,
    cache,
    market,
    new MarketService(config, database, market, keywords),
    keywords,
    mail,
  )
  const due = new Date('2000-01-01T00:00:00.000Z')
  const today = utcDay()
  try {
    const fixtures = [await create('PRO'), await create('PRO')]
    const userIds = fixtures.map(({ id }) => id)
    const targets = [
      ...Array.from({ length: 14 }, (_, index) => 'demo-' + (index + 1)),
      'demo-50001',
    ]
    await db.marketWatch.createMany({
      data: userIds.flatMap((userId) =>
        targets.map((targetId) => ({
          userId,
          kind: 'PRODUCT',
          targetId,
          name: targetId,
          nextCheckAt: due,
        })),
      ),
    })
    const overflow = await db.marketWatch.create({
      data: {
        userId: userIds[0],
        kind: 'PRODUCT',
        targetId: 'demo-80',
        name: 'Overflow',
        nextCheckAt: new Date(due.valueOf() + 1000),
      },
    })
    await watch.daily()
    expect(read).toHaveBeenCalledTimes(15)
    expect(
      await db.watchSnapshot.count({
        where: { userId: { in: userIds }, observedOn: today },
      }),
    ).toBe(28)
    expect(
      await db.marketWatch.findUnique({ where: { id: overflow.id } }),
    ).toMatchObject({ nextCheckAt: overflow.nextCheckAt, lastObservedOn: null })
    const rows = await db.marketWatch.findMany({
      where: { userId: { in: userIds }, targetId: 'demo-50001' },
    })
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.lastObservedOn).toBeNull()
      expect(row.nextCheckAt.valueOf()).toBeGreaterThan(Date.now() + 82_800_000)
    }
  } finally {
    cache.onModuleDestroy()
    await database.$disconnect()
  }
}, 15000)
