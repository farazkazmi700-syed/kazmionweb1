import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../dist/tokens.js'

const [mode, email] = process.argv.slice(2)
const db = new PrismaClient()
try {
  if (mode === 'create' || mode === 'admin') {
    await db.user.create({
      data: {
        email,
        passwordHash: await hashPassword('BrowserShops123!'),
        emailVerifiedAt: new Date(),
        ...(mode === 'admin' && { role: 'ADMIN' }),
        subscription: { create: { plan: 'PRO', status: 'active' } },
      },
    })
  } else if (mode === 'second') {
    const user = await db.user.findUniqueOrThrow({ where: { email } })
    await db.shop.create({
      data: {
        userId: user.id,
        provider: 'DEMO',
        externalId: 'demo-browser-second',
        name: 'Cedar Fixture Studio',
        currency: 'USD',
        syncStatus: 'COMPLETE',
        syncStep: 5,
        lastSyncedAt: new Date(),
      },
    })
  } else if (mode === 'delete') {
    await db.user.deleteMany({ where: { email } })
  } else {
    throw new Error('Unknown browser fixture operation')
  }
} finally {
  await db.$disconnect()
}
