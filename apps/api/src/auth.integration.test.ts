import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { SignJWT } from 'jose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { testEnv } from '../../../scripts/test-services.mjs'
import { hashPassword, newToken, tokenHash } from './tokens.js'

const origin = 'http://localhost:5173'
const base = 'http://127.0.0.1:3105'
const password = 'FixturePassword42!'
const database = new PrismaClient({ datasourceUrl: testEnv.DATABASE_URL })
const api = request(base)
const headers = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Origin: origin,
})
const email = () => 'fixture-' + randomUUID() + '@example.test'
const markedUsers: string[] = []
let server: ChildProcess | undefined
let serverLogs = ''

const tokenCookie = (response: {
  headers: Record<string, string | string[]>
}) => {
  const raw = response.headers['set-cookie']?.[0]
  expect(raw).toContain('HttpOnly')
  expect(raw).toContain('SameSite=Lax')
  return raw.split(';')[0]
}

async function fixture(verified = true, role: 'USER' | 'ADMIN' = 'USER') {
  const address = email()
  markedUsers.push(address)
  return database.user.create({
    data: {
      email: address,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: verified ? new Date() : null,
      role,
    },
  })
}

const login = (account: { email: string }, value = password) =>
  api
    .post('/api/v1/auth/login')
    .set('Origin', origin)
    .send({ email: account.email, password: value })

beforeAll(async () => {
  server = spawn(process.execPath, ['apps/api/dist/main.js'], {
    env: { ...process.env, ...testEnv, PORT: '3105', PUBLIC_ORIGIN: origin },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stdout?.on('data', (chunk) => {
    serverLogs += chunk
  })
  server.stderr?.on('data', (chunk) => {
    serverLogs += chunk
  })
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(base + '/api/v1/health/ready')).ok) return
    } catch {
      /* Wait for the listener. */
    }
    if (server.exitCode !== null) break
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Could not start integration API: ' + serverLogs)
}, 10_000)

afterAll(async () => {
  if (server?.exitCode === null) {
    const closed = new Promise((resolve) => server?.once('exit', resolve))
    server.kill('SIGTERM')
    await closed
  }
  await database.user.deleteMany({ where: { email: { in: markedUsers } } })
  await database.$disconnect()
})

describe('Phase 1 authentication against PostgreSQL and Redis', () => {
  it('reports live dependencies, rejects unexpected origin, and returns request IDs', async () => {
    const ready = await api.get('/api/v1/health/ready').expect(200)
    expect(ready.body.data.status).toBe('ready')
    const malformed = await api
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400)
    expect(malformed.body.error.requestId).toBe(
      malformed.headers['x-request-id'],
    )
    const rejected = await api
      .post('/api/v1/auth/login')
      .set('Origin', 'http://elsewhere.test')
      .send({})
      .expect(403)
    expect(rejected.body.error).toMatchObject({
      code: 'ORIGIN_MISMATCH',
      requestId: rejected.headers['x-request-id'],
    })
  })

  it('rejects an expired, tampered or reused verification token', async () => {
    const user = await fixture(false)
    await login(user).expect(403)
    const expired = newToken()
    const current = newToken()
    for (const [token, expiresAt] of [
      [expired, new Date(Date.now() - 1000)],
      [current, new Date(Date.now() + 60_000)],
    ] as const) {
      await database.authToken.create({
        data: {
          userId: user.id,
          purpose: 'VERIFY_EMAIL',
          tokenHash: tokenHash(token),
          expiresAt,
        },
      })
    }
    const verify = (token: string) =>
      api
        .post('/api/v1/auth/verify-email')
        .set('Origin', origin)
        .send({ token })
    await verify(expired).expect(422)
    await verify(newToken()).expect(422)
    await verify(current).expect(204)
    await verify(current).expect(422)
    await login(user).expect(200)
  })

  it('rejects refresh replay and revokes that session', async () => {
    const user = await fixture()
    const initial = await login(user).expect(200)
    const original = tokenCookie(initial)
    const rotate = (cookie: string) =>
      api.post('/api/v1/auth/refresh').set({ Origin: origin, Cookie: cookie })
    const updated = await rotate(original).expect(200)
    const rotated = tokenCookie(updated)
    expect(rotated).not.toBe(original)
    await rotate(original).expect(401)
    await rotate(rotated).expect(401)
    await api
      .get('/api/v1/account')
      .set(headers(updated.body.data.accessToken))
      .expect(401)
  })

  it('enforces login lockout and rejects tampered or expired JWTs', async () => {
    const user = await fixture()
    for (let attempt = 0; attempt < 5; attempt++)
      await login(user, 'WrongPassword12').expect(401)
    const locked = await login(user).expect(429)
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0)
    const other = await fixture()
    const valid = await login(other).expect(200)
    const access: string = valid.body.data.accessToken
    await api
      .get('/api/v1/account')
      .set(headers(access + 'a'))
      .expect(401)
    const expired = await new SignJWT({ sid: randomUUID() })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('sellerscope')
      .setAudience('sellerscope-web')
      .setSubject(other.id)
      .setExpirationTime(1)
      .sign(new TextEncoder().encode(testEnv.JWT_SECRET))
    await api.get('/api/v1/account').set(headers(expired)).expect(401)
  })

  it('isolates session revocation and enforces admin permissions', async () => {
    const user = await fixture()
    const admin = await fixture(true, 'ADMIN')
    const userAuth = (await login(user).expect(200)).body.data.accessToken
    const adminAuth = (await login(admin).expect(200)).body.data.accessToken
    await api.get('/api/v1/admin/status').set(headers(userAuth)).expect(403)
    await api.get('/api/v1/admin/status').set(headers(adminAuth)).expect(200)
    const sessions = await api
      .get('/api/v1/auth/sessions')
      .set(headers(adminAuth))
      .expect(200)
    const id = sessions.body.data[0].id
    await api
      .delete('/api/v1/auth/sessions/' + id)
      .set(headers(userAuth))
      .expect(404)
    await api
      .delete('/api/v1/auth/sessions/' + id)
      .set(headers(adminAuth))
      .expect(204)
    await api.get('/api/v1/auth/sessions').set(headers(adminAuth)).expect(401)
  })

  it('uses a reset token once and revokes previously issued sessions', async () => {
    const user = await fixture()
    const original = await login(user).expect(200)
    const token = newToken()
    await database.authToken.create({
      data: {
        userId: user.id,
        tokenHash: tokenHash(token),
        purpose: 'RESET_PASSWORD',
        expiresAt: new Date(Date.now() + 60_000),
      },
    })
    const reset = () =>
      api
        .post('/api/v1/auth/reset')
        .set('Origin', origin)
        .send({ token, password: 'ReplacementPassword42!' })
    await reset().expect(204)
    await reset().expect(422)
    await api
      .get('/api/v1/account')
      .set(headers(original.body.data.accessToken))
      .expect(401)
    await login(user).expect(401)
    await login(user, 'ReplacementPassword42!').expect(200)
  })
})
