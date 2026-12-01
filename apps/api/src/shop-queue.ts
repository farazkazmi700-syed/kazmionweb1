import { Inject, Injectable } from '@nestjs/common'
import { Queue } from 'bullmq'
import { z } from 'zod'
import { CONFIG } from './config.js'
import type { Config } from './config.js'

export const queueName = 'sellerscope-shop-sync'
export const syncSteps = [
  'Shop profile',
  'Listings',
  'Orders',
  'Fees',
  'Reviews',
]
export const syncPayload = z
  .object({
    shopId: z.uuid(),
    userId: z.uuid(),
    syncVersion: z.number().int().positive(),
  })
  .strict()
export type SyncPayload = z.infer<typeof syncPayload>

export function redisConnection(value: string) {
  const redis = new URL(value)
  return {
    host: redis.hostname.replace(/^\[|\]$/g, ''),
    port: Number(redis.port || 6379),
    db: Number(redis.pathname.slice(1) || 0),
    username: decodeURIComponent(redis.username) || undefined,
    password: decodeURIComponent(redis.password) || undefined,
    tls: redis.protocol === 'rediss:' ? {} : undefined,
  }
}

@Injectable()
export class ShopQueue {
  readonly queue: Queue
  constructor(@Inject(CONFIG) config: Config) {
    this.queue = new Queue(queueName, {
      connection: {
        ...redisConnection(config.REDIS_URL),
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      },
    })
    this.queue.on('error', () =>
      console.warn('Shop queue connection unavailable'),
    )
  }
  async onModuleInit() {
    await this.queue.waitUntilReady()
  }
  async enqueue(payload: SyncPayload) {
    return this.queue.add('sync', payload, {
      jobId: payload.shopId + '-' + payload.syncVersion,
      attempts: 5,
      backoff: { type: 'exponential', delay: 2_000, jitter: 0.4 },
      removeOnComplete: true,
      removeOnFail: { age: 86400, count: 1000 },
    })
  }
  async onModuleDestroy() {
    await this.queue.close()
  }
}
