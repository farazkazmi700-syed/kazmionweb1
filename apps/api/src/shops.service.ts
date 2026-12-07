import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { User } from '@prisma/client'
import { plans } from '@sellerscope/shared'
import type { ConnectedShop, ShopsResult } from '@sellerscope/shared'
import { z } from 'zod'
import {
  EtsyAuthorization,
  EtsyClient,
  EtsyNotFound,
  EtsyRetry,
  etsyScopes,
} from './etsy.js'
import type { profileSchema } from './etsy.js'
import { problem } from './http.js'
import { ownerPlan } from './entitlements.js'
import { Cache, Database } from './infra.js'
import { ShopQueue, syncSteps } from './shop-queue.js'
import type { SyncPayload } from './shop-queue.js'
import { newToken, tokenHash, validToken } from './tokens.js'

type Tx = Prisma.TransactionClient
type Profile = z.infer<typeof profileSchema>
type Owner = { userId: string; sessionId: string }
const oauthState = z.object({
  verifier: z.string(),
  owner: z.object({ userId: z.uuid(), sessionId: z.uuid() }).nullable(),
})
const startSync = (now: Date) => ({
  syncRequestedAt: now,
  syncStartedAt: null,
  syncStep: 0,
  syncOffset: 0,
  syncWindow: 0,
  syncStatus: 'QUEUED' as const,
})
export const etsyOAuthAge = 600
const cooldown = 60_000
const demoExternalId = 'demo-juniper'
const missing = () =>
  problem(404, 'SHOP_NOT_FOUND', 'This shop is unavailable.')
const statusSelection = {
  id: true,
  name: true,
  currency: true,
  provider: true,
  status: true,
  lastSyncedAt: true,
  syncStatus: true,
  syncStep: true,
  account: { select: { scopes: true } },
  _count: {
    select: {
      listings: true,
      orders: true,
      ledgerEntries: true,
      reviews: true,
    },
  },
} satisfies Prisma.ShopSelect
type ShopProjection = Prisma.ShopGetPayload<{ select: typeof statusSelection }>

function view(shop: ShopProjection): ConnectedShop {
  return {
    id: shop.id,
    name: shop.name,
    currency: shop.currency,
    provider: shop.provider === 'ETSY' ? 'ETSY' : 'DEMO',
    status: shop.status,
    lastSyncedAt: shop.lastSyncedAt?.toISOString() ?? null,
    scopes: shop.account?.scopes ?? [],
    counts: shop._count,
    sync: {
      status: shop.syncStatus,
      step: ['QUEUED', 'RUNNING'].includes(shop.syncStatus)
        ? (syncSteps[shop.syncStep] ?? 'Finishing')
        : null,
      percent: Math.min(
        100,
        Math.floor((100 * shop.syncStep) / syncSteps.length),
      ),
    },
  }
}

@Injectable()
export class ShopsService {
  constructor(
    private readonly db: Database,
    private readonly cache: Cache,
    private readonly etsy: EtsyClient,
    private readonly jobs: ShopQueue,
  ) {}

  get etsyAvailable() {
    return this.etsy.available
  }

  async shops(userId: string): Promise<ShopsResult> {
    const [shops, limit] = await Promise.all([
      this.db.shop.findMany({
        where: { userId, provider: { in: ['DEMO', 'ETSY'] } },
        select: statusSelection,
        orderBy: { createdAt: 'asc' },
      }),
      this.limit(this.db, userId),
    ])
    return {
      shops: shops.map(view),
      etsy: this.etsyAvailable,
      demo: !this.etsyAvailable,
      limit,
    }
  }

  async status(userId: string, id: string) {
    const shop = await this.db.shop.findFirst({
      where: { userId, id, provider: { in: ['DEMO', 'ETSY'] } },
      select: statusSelection,
    })
    if (!shop) throw missing()
    return view(shop)
  }

  private async limit(tx: Tx, userId: string) {
    return plans[await ownerPlan(tx, userId)].shopLimit
  }

  private async lockUser(tx: Tx, userId: string) {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`
  }

  private async ensureSlot(
    tx: Tx,
    userId: string,
    existing: { status: string } | null,
  ) {
    if (existing && existing.status !== 'DISCONNECTED') return
    const limit = await this.limit(tx, userId)
    if (
      limit !== null &&
      (await tx.shop.count({
        where: { userId, status: { not: 'DISCONNECTED' } },
      })) >= limit
    ) {
      throw problem(
        409,
        'SHOP_LIMIT',
        'Your plan has reached its connected shop limit.',
      )
    }
  }

  private async enqueue(job: SyncPayload) {
    try {
      await this.jobs.enqueue(job)
    } catch {
      console.warn('Shop sync queued for recovery')
    }
  }

  async addDemo(userId: string) {
    if (this.etsyAvailable)
      throw problem(
        409,
        'DEMO_UNAVAILABLE',
        'Use Etsy to connect a shop in this environment.',
      )
    const job = await this.db.$transaction(async (tx) => {
      await this.lockUser(tx, userId)
      const key = {
        userId,
        provider: 'DEMO' as const,
        externalId: demoExternalId,
      }
      const existing = await tx.shop.findUnique({
        where: { userId_provider_externalId: key },
      })
      if (existing?.status === 'ACTIVE')
        return {
          userId,
          shopId: existing.id,
          syncVersion: existing.syncVersion,
        }
      await this.ensureSlot(tx, userId, existing)
      const fields = {
        ...startSync(new Date()),
        status: 'ACTIVE' as const,
        name: 'Juniper Paper Studio',
        currency: 'USD',
      }
      const shop = await tx.shop.upsert({
        where: { userId_provider_externalId: key },
        create: { ...key, ...fields, syncVersion: 1 },
        update: { ...fields, syncVersion: { increment: 1 } },
      })
      return { userId, shopId: shop.id, syncVersion: shop.syncVersion }
    })
    await this.enqueue(job)
    return this.status(userId, job.shopId)
  }

  async sync(userId: string, id: string) {
    const job = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM shops WHERE id = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`
      const shop = await tx.shop.findFirst({
        where: { userId, id, provider: { in: ['ETSY', 'DEMO'] } },
      })
      if (!shop) throw missing()
      if (shop.status !== 'ACTIVE')
        throw problem(
          409,
          'SHOP_INACTIVE',
          'Reconnect this shop before syncing.',
        )
      if (shop.syncStatus === 'QUEUED' || shop.syncStatus === 'RUNNING')
        return { userId, shopId: id, syncVersion: shop.syncVersion }
      if (
        shop.syncStatus !== 'FAILED' &&
        Date.now() - (shop.syncRequestedAt?.getTime() ?? 0) < cooldown
      )
        throw Object.assign(
          problem(
            429,
            'SYNC_COOLDOWN',
            'Wait one minute between manual syncs.',
          ),
          {
            retryAfter: Math.ceil(
              (cooldown - Date.now() + shop.syncRequestedAt!.getTime()) / 1000,
            ),
          },
        )
      const failed = shop.syncStatus === 'FAILED' && shop.syncStartedAt
      const fields = failed
        ? { syncStatus: 'QUEUED' as const, syncRequestedAt: new Date() }
        : startSync(new Date())
      const updated = await tx.shop.update({
        where: { userId_id: { userId, id } },
        data: { ...fields, syncVersion: { increment: 1 } },
      })
      return { userId, shopId: id, syncVersion: updated.syncVersion }
    })
    await this.enqueue(job)
    return this.status(userId, id)
  }

  async disconnect(userId: string, id: string, deleteData: boolean) {
    await this.db.$transaction(async (tx) => {
      await this.lockUser(tx, userId)
      const shop = await tx.shop.findFirst({
        where: { userId, id, provider: { in: ['ETSY', 'DEMO'] } },
      })
      if (!shop) throw missing()
      if (shop.accountId) {
        await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${shop.accountId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`
      }
      const where = { userId_id: { userId, id } }
      if (deleteData) await tx.shop.delete({ where })
      else {
        await tx.shop.update({
          where,
          data: {
            status: 'DISCONNECTED',
            accountId: null,
            syncStatus: 'IDLE',
            syncStep: 0,
            syncOffset: 0,
            syncWindow: 0,
            syncVersion: { increment: 1 },
            syncStartedAt: null,
          },
        })
        await tx.podConnection.updateMany({
          where: { userId, shopId: id, secret: { not: null } },
          data: { secret: null, position: 0, version: { increment: 1 } },
        })
      }
      if (
        shop.accountId &&
        !(await tx.shop.count({
          where: {
            userId,
            accountId: shop.accountId,
            status: { not: 'DISCONNECTED' },
          },
        }))
      ) {
        await tx.account.updateMany({
          where: { userId, id: shop.accountId },
          data: {
            sealedCredentials: null,
            keyId: null,
            expiresAt: null,
            scopes: [],
          },
        })
      }
    })
  }

  async begin(owner: Owner | null) {
    if (!this.etsyAvailable)
      throw problem(503, 'ETSY_UNAVAILABLE', 'Etsy sign-in is unavailable.')
    const state = newToken()
    const binding = newToken()
    const { authorizeUrl, verifier } = this.etsy.begin(state)
    await this.cache.set(
      'etsy:oauth:' + tokenHash(state),
      JSON.stringify({ owner, verifier, binding: tokenHash(binding) }),
      'EX',
      etsyOAuthAge,
    )
    return { authorizeUrl, binding }
  }

  async complete(
    state: unknown,
    code: unknown,
    binding: string,
    refresh: string,
  ) {
    if (
      !this.etsyAvailable ||
      typeof state !== 'string' ||
      !validToken(state) ||
      !validToken(binding) ||
      typeof code !== 'string' ||
      !code.length ||
      code.length > 2048
    )
      throw problem(401, 'ETSY_STATE', 'Start the Etsy connection again.')
    const serialized = await this.cache.takeOAuth(
      'etsy:oauth:' + tokenHash(state),
      tokenHash(binding),
    )
    if (!serialized)
      throw problem(401, 'ETSY_STATE', 'Start the Etsy connection again.')
    const saved = oauthState.parse(JSON.parse(serialized))
    if (saved.owner) {
      if (
        !validToken(refresh) ||
        !(await this.db.session.findFirst({
          where: {
            id: saved.owner.sessionId,
            userId: saved.owner.userId,
            refreshHash: tokenHash(refresh),
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        }))
      )
        throw problem(
          401,
          'ETSY_STATE',
          'Your sign-in session changed. Start the Etsy connection again.',
        )
    }
    try {
      const token = await this.etsy.exchange(code, saved.verifier)
      const scopes = token.scopes ?? [...etsyScopes]
      if (etsyScopes.some((scope) => !scopes.includes(scope)))
        throw new EtsyAuthorization()
      const identity = await this.etsy.identity(token.credentials.access)
      const subject = identity.user_id
      const where = { provider: 'ETSY' as const, subject }
      const known = await this.db.account.findUnique({
        where: { provider_subject: where },
        select: { userId: true },
      })
      if (saved.owner && known && saved.owner.userId !== known.userId)
        throw problem(
          409,
          'ETSY_CONFLICT',
          'This Etsy identity belongs to another SellerScope account.',
        )
      if (!saved.owner && known) {
        const user = await this.db.user.findUniqueOrThrow({
          where: { id: known.userId },
        })
        return { user, job: null, login: true }
      }
      const email =
        !known && !saved.owner
          ? await this.etsy.email(subject, token.credentials.access)
          : undefined
      let profile: Profile | undefined
      try {
        if (identity.shop_id || saved.owner)
          profile = await this.etsy.ownedShop(subject, token.credentials.access)
      } catch (error) {
        if (!(error instanceof EtsyNotFound)) throw error
      }
      if (profile && identity.shop_id && profile.shop_id !== identity.shop_id)
        throw new EtsyAuthorization()
      if (!profile && saved.owner)
        throw problem(
          404,
          'ETSY_NO_SHOP',
          'Etsy did not return a shop owned by this account.',
        )
      const outcome = await this.db.$transaction(async (tx) => {
        const owner = saved.owner?.userId
        if (!owner && !email) throw new EtsyAuthorization()
        let user: User
        if (owner) {
          await this.lockUser(tx, owner)
          if (
            saved.owner &&
            !(await tx.session.findFirst({
              where: {
                id: saved.owner.sessionId,
                userId: owner,
                revokedAt: null,
                expiresAt: { gt: new Date() },
              },
              select: { id: true },
            }))
          )
            throw new EtsyAuthorization()
          user = await tx.user.findUniqueOrThrow({ where: { id: owner } })
        } else {
          if (await tx.user.findUnique({ where: { email } }))
            throw problem(
              409,
              'ETSY_EMAIL_EXISTS',
              'Sign in to your SellerScope account, then connect Etsy in Connected shops.',
            )
          user = await tx.user.create({ data: { email: email! } })
        }
        const current = await tx.account.findUnique({
          where: { provider_subject: where },
        })
        if (current && current.userId !== user.id)
          throw problem(
            409,
            'ETSY_CONFLICT',
            'This Etsy identity belongs to another SellerScope account.',
          )
        const key = profile && {
          userId: user.id,
          provider: 'ETSY' as const,
          externalId: profile.shop_id,
        }
        const existing = key
          ? await tx.shop.findUnique({
              where: { userId_provider_externalId: key },
            })
          : null
        if (key) await this.ensureSlot(tx, user.id, existing)
        const fields = profile
          ? {
              sealedCredentials: this.etsy.seal(
                user.id,
                subject,
                token.credentials,
              ),
              keyId: this.etsy.keyId,
              expiresAt: token.expiresAt,
              scopes,
            }
          : {}
        const account = current
          ? await tx.account.update({
              where: { userId_id: { userId: user.id, id: current.id } },
              data: fields,
            })
          : await tx.account.create({
              data: { ...where, userId: user.id, scopes: [], ...fields },
            })
        if (!profile || !key) return { user, job: null }
        const shopFields = {
          ...startSync(new Date()),
          accountId: account.id,
          status: 'ACTIVE' as const,
          name: profile.shop_name,
          currency: profile.currency_code,
          providerCreatedAt: profile.created_timestamp,
          reviewCount: profile.review_count,
          reviewAverage: profile.review_average,
        }
        const shop = await tx.shop.upsert({
          where: { userId_provider_externalId: key },
          create: { ...key, ...shopFields, syncVersion: 1 },
          update: { ...shopFields, syncVersion: { increment: 1 } },
        })
        return {
          user,
          job: {
            userId: user.id,
            shopId: shop.id,
            syncVersion: shop.syncVersion,
          },
        }
      })
      if (outcome.job) await this.enqueue(outcome.job)
      return { ...outcome, login: !saved.owner }
    } catch (error) {
      if (error instanceof EtsyRetry)
        throw problem(
          429,
          'ETSY_RATE',
          'Etsy is receiving too many requests. Try again shortly.',
        )
      if (error instanceof EtsyAuthorization)
        throw problem(
          401,
          'ETSY_AUTH',
          'Etsy authorization failed. Start again.',
        )
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw problem(
          409,
          'ETSY_CONFLICT',
          'This Etsy identity or email is already in use. Sign in and reconnect.',
        )
      throw error
    }
  }
}
