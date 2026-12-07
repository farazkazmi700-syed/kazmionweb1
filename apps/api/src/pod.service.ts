import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import type { PodConnection, Prisma } from '@prisma/client'
import type { PodConnect, PodConnectionInfo } from '@sellerscope/shared'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { problem } from './http.js'
import { Database } from './infra.js'
import { PodProvider } from './pod-provider.js'

const missing = () =>
  problem(
    404,
    'POD_NOT_FOUND',
    'This shop or fulfillment connection is unavailable.',
  )
const unavailable = () =>
  problem(
    503,
    'POD_DISABLED',
    'Fulfillment connections require a configured encryption key.',
  )
const view = ({
  id,
  vendor,
  store,
  currency,
  secret,
  position,
  lastSyncedAt,
}: PodConnection): PodConnectionInfo => ({
  id,
  vendor,
  store,
  currency,
  connected: Boolean(secret),
  hasMore: position > 0,
  lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
})
type Account = {
  userId: string
  shopId: string
  vendor: PodConnect['vendor']
  store: string
}
const aad = ({ userId, shopId, vendor, store }: Account) =>
  JSON.stringify([userId, shopId, vendor, store])

@Injectable()
export class PodService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly db: Database,
    private readonly provider: PodProvider,
  ) {}

  private key() {
    if (!this.config.POD_TOKEN_KEY) throw unavailable()
    return Buffer.from(this.config.POD_TOKEN_KEY, 'hex')
  }

  private async shop(
    db: Prisma.TransactionClient,
    userId: string,
    shopId: string,
  ) {
    if (
      !(await db.shop.findFirst({
        where: {
          id: shopId,
          userId,
          status: 'ACTIVE',
          provider: { in: ['ETSY', 'DEMO'] },
        },
        select: { id: true },
      }))
    )
      throw missing()
  }

  private async lockShop(
    db: Prisma.TransactionClient,
    userId: string,
    shopId: string,
  ) {
    const records = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM shops WHERE "userId"=${userId}::uuid AND id=${shopId}::uuid
        AND status='ACTIVE' AND provider IN ('DEMO','ETSY') FOR UPDATE
    `
    if (!records.length) throw missing()
  }

  async connections(userId: string, shopId: string) {
    await this.shop(this.db, userId, shopId)
    const rows = await this.db.podConnection.findMany({
      where: { userId, shopId },
      orderBy: [{ vendor: 'asc' }, { store: 'asc' }],
    })
    return {
      enabled: Boolean(this.config.POD_TOKEN_KEY),
      connections: rows.map(view),
    }
  }

  async connect(userId: string, request: PodConnect) {
    const key = this.key()
    const { shopId, vendor, store, currency, token } = request
    await this.shop(this.db, userId, shopId)
    await this.provider.verify(request)
    const account = { userId, shopId, vendor, store }
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(Buffer.from(aad(account)))
    const text = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
    const secret = [iv, cipher.getAuthTag(), text]
      .map((part) => part.toString('base64url'))
      .join('.')
    return this.db.$transaction(async (db) => {
      await this.lockShop(db, userId, shopId)
      return view(
        await db.podConnection.upsert({
          where: { userId_shopId_vendor_store: account },
          create: { ...account, currency, secret },
          update: { currency, secret, position: 0, version: { increment: 1 } },
        }),
      )
    })
  }

  private token(connection: PodConnection) {
    const key = this.key()
    try {
      const [iv, tag, text] = (connection.secret ?? '')
        .split('.')
        .map((part) => Buffer.from(part, 'base64url'))
      const decipher = createDecipheriv('aes-256-gcm', key, iv)
      decipher.setAAD(Buffer.from(aad(connection)))
      decipher.setAuthTag(tag)
      return Buffer.concat([decipher.update(text), decipher.final()]).toString(
        'utf8',
      )
    } catch {
      throw problem(
        409,
        'POD_RECONNECT',
        'Reconnect this fulfillment account to refresh its token.',
      )
    }
  }

  async sync(userId: string, id: string) {
    const connection = await this.db.podConnection.findFirst({
      where: { id, userId, secret: { not: null }, shop: { status: 'ACTIVE' } },
    })
    if (!connection) throw missing()
    const { shopId, vendor, store, currency, version, position } = connection
    const page = await this.provider.orders(
      { vendor, store, currency, token: this.token(connection) },
      position,
    )
    return this.db.$transaction(
      async (db) => {
        await this.lockShop(db, userId, shopId)
        const claimed = await db.podConnection.updateMany({
          where: {
            id,
            userId,
            version,
            secret: { not: null },
            shop: { status: 'ACTIVE' },
          },
          data: {
            position: page.next,
            version: { increment: 1 },
            lastSyncedAt: new Date(),
          },
        })
        if (!claimed.count)
          throw problem(
            409,
            'POD_SYNC_CHANGED',
            'The connection changed during sync. Try again.',
          )
        const refs = [
          ...new Set(page.charges.map(({ reference }) => reference)),
        ]
        const orders = await db.order.findMany({
          where: { userId, shopId, externalId: { in: refs } },
          select: { externalId: true, id: true },
        })
        const known = new Map(orders.map((row) => [row.externalId, row.id]))
        let imported = 0
        for (const charge of page.charges) {
          const orderId = known.get(charge.reference)
          if (!orderId) continue
          const identity = {
            userId,
            shopId,
            connectionId: id,
            vendorOrder: charge.vendorOrder,
          }
          const data = {
            orderId,
            currency: charge.currency,
            units: charge.units,
            cogsMinor: charge.cogsMinor,
            shippingMinor: charge.shippingMinor,
          }
          await db.podCharge.upsert({
            where: { userId_shopId_connectionId_vendorOrder: identity },
            create: { ...identity, ...data },
            update: data,
          })
          imported++
        }
        return {
          imported,
          unmatched: page.charges.length - imported,
          hasMore: page.next > 0,
        }
      },
      { timeout: 10_000 },
    )
  }

  async disconnect(userId: string, id: string) {
    const result = await this.db.podConnection.updateMany({
      where: { id, userId, secret: { not: null } },
      data: { secret: null, position: 0, version: { increment: 1 } },
    })
    if (!result.count) throw missing()
  }
}
