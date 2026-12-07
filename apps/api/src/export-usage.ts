import type { Prisma } from '@prisma/client'
import { aiWeek } from './ai-credits.js'

export function recordExport(db: Prisma.TransactionClient, userId: string) {
  const { week } = aiWeek(new Date())
  return db.exportUsage.upsert({
    where: { userId_week: { userId, week } },
    create: { userId, week, count: 1 },
    update: { count: { increment: 1 } },
  })
}
