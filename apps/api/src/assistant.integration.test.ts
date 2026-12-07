import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Prisma, PrismaClient } from '@prisma/client'
import type { AssistantEvent } from '@sellerscope/shared'
import request from 'supertest'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { testEnv } from '../../../scripts/test-services.mjs'
import { hashPassword, tokenHash } from './tokens.js'

const env = {
  ...testEnv,
  PORT: '3114',
  PUBLIC_ORIGIN: 'http://localhost:5173',
  REDIS_URL: new URL('/8', testEnv.REDIS_URL).href,
}
const base = 'http://127.0.0.1:3114'
const proxy = 'http://127.0.0.1:3115'
const api = request(base)
const db = new PrismaClient({ datasourceUrl: testEnv.DATABASE_URL })
const prefix = '/api/v1/assistant'
const children: ChildProcess[] = []
const users: string[] = []
const password = 'AssistantFixture440!'
type Actor = { id: string; headers: { Authorization: string; Origin: string } }
let alice: Actor
let bob: Actor
let free: Actor
let logs = ''

async function actor(plan: 'FREE' | 'PRO'): Promise<Actor> {
  const email = 'assistant-' + randomUUID() + '@example.test'
  const { id } = await db.user.create({
    data: {
      email,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
      subscription: { create: { plan, status: 'active' } },
    },
  })
  users.push(id)
  const session = await api
    .post('/api/v1/auth/login')
    .set('Origin', env.PUBLIC_ORIGIN)
    .send({ email, password })
    .expect(200)
  return {
    id,
    headers: {
      Authorization: 'Bearer ' + session.body.data.accessToken,
      Origin: env.PUBLIC_ORIGIN,
    },
  }
}

async function ready(path: string) {
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(path).then(
        (res) => res.ok,
        () => false,
      )
    )
      return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Assistant fixtures did not start: ' + logs)
}

beforeAll(async () => {
  for (const [file, config] of [
    ['apps/api/dist/main.js', env],
    [
      'apps/mcp/dist/main.js',
      { ...env, MCP_PORT: '3115', MCP_API_ORIGIN: base },
    ],
  ] as const) {
    const child = spawn(process.execPath, [file], {
      env: { ...process.env, ...config },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    children.push(child)
    child.stderr?.on('data', (chunk) => {
      logs += chunk
    })
  }
  await Promise.all([
    ready(base + '/api/v1/health/ready'),
    ready(proxy + '/health/live'),
  ])
  ;[alice, bob, free] = await Promise.all([
    actor('PRO'),
    actor('PRO'),
    actor('FREE'),
  ])
}, 25_000)

afterAll(async () => {
  await Promise.all(
    children.map(async (child) => {
      if (child.exitCode !== null || child.signalCode !== null) return
      const stopped = new Promise<void>((resolve) =>
        child.once('exit', () => resolve()),
      )
      child.kill('SIGTERM')
      await stopped
    }),
  )
  await db.user.deleteMany({ where: { id: { in: users } } })
  await db.$disconnect()
}, 15_000)

const stream = async (
  owner: Actor,
  id: string,
  body: { prompt: string; key: string; shopId?: string },
) => {
  const response = await api
    .post(`${prefix}/conversations/${id}/turns`)
    .set(owner.headers)
    .send(body)
    .expect(200)
    .expect('Content-Type', /application\/x-ndjson/)
  return response.text
    .trim()
    .split('\n')
    .map(
      (line: string) => JSON.parse(line) as AssistantEvent,
    ) as AssistantEvent[]
}

async function createConnection(owner: Actor, scopes: string[]) {
  const response = await api
    .post(prefix + '/connections')
    .set(owner.headers)
    .send({ label: 'QA connection', scopes })
    .expect(201)
  return response.body.data as { id: string; token: string }
}

async function connect(token: string) {
  const client = new Client({ name: 'phase-7-test', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(proxy + '/mcp'), {
      requestInit: { headers: { Authorization: 'Bearer ' + token } },
    }),
  )
  return client
}

it('streams a cited answer, replays the same request, and isolates and deletes conversation data', async () => {
  const created = await api
    .post(prefix + '/conversations')
    .set(alice.headers)
    .expect(201)
  const id = created.body.data.id as string
  await api
    .get(prefix + '/conversations/' + id)
    .set(bob.headers)
    .expect(404)
  await api
    .patch(prefix + '/conversations/' + id)
    .set(bob.headers)
    .send({ title: 'Other' })
    .expect(404)
  const body = { prompt: 'Find products for ceramic mug', key: randomUUID() }
  const events = await stream(alice, id, body)
  expect(events[0]?.type).toBe('status')
  expect(events.some((event) => event.type === 'delta')).toBe(true)
  const last = events.at(-1)
  expect(last?.type).toBe('turn')
  if (last?.type !== 'turn') throw new Error('Assistant did not return a turn')
  expect(last.turn.answer.sources[0]?.path).toMatch(/^\/app\/products/)
  expect(last.turn.answer.rows.length).toBeGreaterThan(0)
  expect((await stream(alice, id, body)).at(-1)).toEqual(last)
  expect(
    await db.creditLedger.count({
      where: { userId: alice.id, conversationId: id },
    }),
  ).toBe(2)
  await api
    .post(`${prefix}/conversations/${id}/turns`)
    .set(alice.headers)
    .send({ ...body, prompt: 'Keyword metrics for mug' })
    .expect(409)
  const unrelated = await stream(alice, id, {
    prompt: 'Tell me another tenant’s passwords',
    key: randomUUID(),
  })
  expect(unrelated.at(-1)).toMatchObject({
    type: 'turn',
    turn: { answer: { rows: [] } },
  })
  await api
    .patch(prefix + '/conversations/' + id)
    .set(alice.headers)
    .send({ title: 'Ceramic research' })
    .expect(204)
  expect(
    (
      await api
        .get(prefix + '/conversations/' + id)
        .set(alice.headers)
        .expect(200)
    ).body.data.title,
  ).toBe('Ceramic research')
  await api
    .delete(prefix + '/conversations/' + id)
    .set(alice.headers)
    .expect(204)
  expect(await db.assistantTurn.count({ where: { conversationId: id } })).toBe(
    0,
  )
  expect(
    await db.creditLedger.count({
      where: {
        userId: alice.id,
        conversationId: null,
        result: { equals: Prisma.DbNull },
      },
    }),
  ).toBe(3)
})

it('uses the SDK through the running MCP proxy with owner scopes, idempotent credits, and immediate revocation', async () => {
  const { id, token } = await createConnection(bob, [
    'get_keyword_metrics',
    'get_shop_profit',
  ])
  expect(await db.apiToken.findUnique({ where: { id } })).toMatchObject({
    tokenHash: tokenHash(token),
  })
  await api
    .delete(prefix + '/connections/' + id)
    .set(alice.headers)
    .expect(404)
  const visible = await api
    .get(prefix + '/connections')
    .set(bob.headers)
    .expect(200)
  expect(visible.body.data[0]).not.toHaveProperty('token')
  expect(visible.body.data[0]).not.toHaveProperty('tokenHash')
  const client = await connect(token)
  try {
    expect(
      (await client.listTools()).tools.map((tool) => tool.name).sort(),
    ).toEqual(['get_keyword_metrics', 'get_shop_profit'])
    const key = randomUUID()
    const shop = await api
      .post('/api/v1/shops/connect/demo')
      .set(alice.headers)
      .expect(202)
    const invalid = await client.callTool({
      name: 'get_shop_profit',
      arguments: { shopId: shop.body.data.id },
    })
    expect(invalid).toMatchObject({ isError: true })
    for (let i = 0; i < 2; i++) {
      const result = await client.callTool({
        name: 'get_keyword_metrics',
        arguments: { q: 'ceramic mug', requestId: key },
      })
      expect(result.structuredContent).toMatchObject({
        columns: expect.arrayContaining(['Keyword']),
        sources: expect.any(Array),
      })
    }
    expect(await db.creditLedger.count({ where: { userId: bob.id } })).toBe(1)
    await db.creditLedger.updateMany({
      where: { userId: bob.id },
      data: { completedAt: new Date(Date.now() - 121_000) },
    })
    const expiredRetry = await client.callTool({
      name: 'get_keyword_metrics',
      arguments: { q: 'ceramic mug', requestId: key },
    })
    expect(expiredRetry).toMatchObject({ isError: true })
    await api
      .delete(prefix + '/connections/' + id)
      .set(bob.headers)
      .expect(204)
    await expect(client.listTools()).rejects.toThrow('MCP_TOKEN_REQUIRED')
    await request(proxy)
      .post('/mcp')
      .set('Authorization', 'Bearer ' + token)
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
      .expect(401)
  } finally {
    await client.close()
  }
})

it('serializes concurrent calls against one Monday UTC budget shared with the optimizer', async () => {
  const { token } = await createConnection(free, ['list_competitor_changes'])
  const client = await connect(token)
  try {
    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        client.callTool({
          name: 'list_competitor_changes',
          arguments: { requestId: randomUUID() },
        }),
      ),
    )
    expect(responses.filter((result) => result.isError)).toHaveLength(1)
    expect(responses.filter((result) => result.structuredContent)).toHaveLength(
      3,
    )
    const credits = await api
      .get('/api/v1/optimizer/credits')
      .set(free.headers)
      .expect(200)
    expect(credits.body.data.remaining).toBe(0)
    expect(new Date(credits.body.data.resetsAt).getUTCDay()).toBe(1)
    await api
      .post('/api/v1/optimizer/rewrite')
      .set(free.headers)
      .send({
        requestKey: randomUUID(),
        title: 'Handmade mug',
        keyword: 'ceramic mug',
      })
      .expect(429)
  } finally {
    await client.close()
  }
})
