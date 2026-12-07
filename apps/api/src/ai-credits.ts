import { Prisma } from '@prisma/client'
import { utcDay } from './keyword-estimates.js'

export function aiWeek(now: Date) {
  const week = utcDay(now)
  week.setUTCDate(week.getUTCDate() - ((week.getUTCDay() + 6) % 7))
  return {
    week,
    resetsAt: new Date(week.valueOf() + 7 * 86_400_000).toISOString(),
  }
}

export async function aiCreditsUsed(
  db: Prisma.TransactionClient,
  userId: string,
  week: Date,
  now: Date,
) {
  const [rewrites, assistant] = await Promise.all([
    db.optimizerCreditUse.count({
      where: {
        userId,
        week,
        OR: [{ result: { not: Prisma.DbNull } }, { expiresAt: { gt: now } }],
      },
    }),
    db.creditLedger.count({
      where: {
        userId,
        week,
        OR: [{ completedAt: { not: null } }, { expiresAt: { gt: now } }],
      },
    }),
  ])
  return rewrites + assistant
}
