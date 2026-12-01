import { startShopWorker } from '@sellerscope/api/shop-worker'
import { Worker } from 'bullmq'
import { z } from 'zod'

const redis = new URL(
  z.url({ protocol: /^rediss?$/ }).parse(process.env.REDIS_URL),
)
const payload = z.object({ kind: z.literal('health') }).strict()
const worker = new Worker(
  'sellerscope-system',
  async (job) => {
    payload.parse(job.data)
    return { status: 'ok' }
  },
  {
    connection: {
      host: redis.hostname,
      port: Number(redis.port || 6379),
      db: Number(redis.pathname.slice(1) || 0),
      username: decodeURIComponent(redis.username) || undefined,
      password: decodeURIComponent(redis.password) || undefined,
      tls: redis.protocol === 'rediss:' ? {} : undefined,
    },
  },
)
worker.on('error', () => console.error('Worker Redis operation failed'))
await worker.waitUntilReady()
const closeShops = await startShopWorker()
console.log('SellerScope worker ready')
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    void Promise.all([worker.close(), closeShops()])
  })
