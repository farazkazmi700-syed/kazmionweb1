import type { Prisma } from '@prisma/client'
import type { PlanName } from '@sellerscope/shared'

export const entitlementSelect = {
  planOverride: true,
  subscription: { select: { plan: true } },
} as const

export function effectivePlan(
  user?: {
    planOverride: PlanName | null
    subscription: { plan: PlanName } | null
  } | null,
): PlanName {
  return user?.planOverride ?? user?.subscription?.plan ?? 'FREE'
}

export async function ownerPlan(db: Prisma.TransactionClient, id: string) {
  return effectivePlan(
    await db.user.findUnique({ where: { id }, select: entitlementSelect }),
  )
}

export const paidResearchOwner: Prisma.UserWhereInput = {
  OR: [
    { planOverride: { not: 'FREE' } },
    { planOverride: null, subscription: { is: { plan: { not: 'FREE' } } } },
  ],
}
