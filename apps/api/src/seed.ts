import { PrismaClient } from '@prisma/client'
import { readConfig } from './config.js'
import { hashPassword } from './tokens.js'

const config = readConfig()
if (config.DEMO_EMAIL && config.DEMO_PASSWORD) {
  const db = new PrismaClient({ datasourceUrl: config.DATABASE_URL })
  try {
    await db.user.upsert({
      where: { email: config.DEMO_EMAIL.toLowerCase() },
      create: {
        email: config.DEMO_EMAIL.toLowerCase(),
        passwordHash: await hashPassword(config.DEMO_PASSWORD),
        emailVerifiedAt: new Date(),
      },
      update: {},
    })
  } finally {
    await db.$disconnect()
  }
}
