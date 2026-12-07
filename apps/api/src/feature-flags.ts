import type { Prisma } from '@prisma/client'

export const featureFlags = {
  paid_checkout: true,
  seller_assistant: true,
} as const
export type FeatureFlagKey = keyof typeof featureFlags

export async function featureEnabled(
  db: Prisma.TransactionClient,
  key: FeatureFlagKey,
) {
  return (
    (
      await db.featureFlag.findUnique({
        where: { key },
        select: { enabled: true },
      })
    )?.enabled ?? featureFlags[key]
  )
}
