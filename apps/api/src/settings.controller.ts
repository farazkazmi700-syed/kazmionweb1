import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import type { Response } from 'express'
import { z } from 'zod'
import { AuthService } from './auth.service.js'
import { BillingService } from './billing.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import { Database } from './infra.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'
import { cookieOptions, refreshName } from './tokens.js'

const profile = { displayName: true, watchEmailEnabled: true } as const
const profileInput = z
  .object({
    displayName: z.string().trim().max(80).nullable(),
    watchEmailEnabled: z.boolean(),
  })
  .strict()

@Controller('account/settings')
@UseGuards(SignedIn)
export class SettingsController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly db: Database,
    private readonly billing: BillingService,
  ) {}

  private async actor(req: AuthenticatedRequest, action: string) {
    if (req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    const id = req.principal.user.id
    await this.auth.limit('settings:' + action + ':' + id, 8, 60)
    return id
  }

  @Get()
  async get(@Req() req: AuthenticatedRequest) {
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: req.principal.user.id },
      select: { ...profile, accounts: { select: { provider: true } } },
    })
    return { data: user }
  }

  @Patch()
  async patch(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const userId = await this.actor(req, 'profile')
    const value = input(profileInput, body)
    return {
      data: await this.db.user.update({
        where: { id: userId },
        data: { ...value, displayName: value.displayName || null },
        select: profile,
      }),
    }
  }

  @Post('export')
  @HttpCode(200)
  async export(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    const id = await this.actor(req, 'export')
    const account = await this.db.user.findUniqueOrThrow({
      where: { id },
      select: {
        email: true,
        emailVerifiedAt: true,
        role: true,
        createdAt: true,
        ...profile,
        accounts: { select: { provider: true } },
        subscription: {
          select: { plan: true, status: true, currentPeriodEndsAt: true },
        },
        apiTokens: {
          select: {
            label: true,
            scopes: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
          },
        },
        sessions: {
          select: {
            deviceLabel: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
          },
        },
        shops: {
          select: {
            provider: true,
            externalId: true,
            name: true,
            currency: true,
            status: true,
            lastSyncedAt: true,
            listings: { include: { costs: true } },
            orders: { include: { items: true, fees: true, podCharges: true } },
            ledgerEntries: true,
            reviews: true,
            podConnections: {
              select: {
                vendor: true,
                store: true,
                currency: true,
                lastSyncedAt: true,
              },
            },
          },
        },
        keywordFolders: true,
        keywordLists: { include: { items: true } },
        keywordAccess: true,
        savedKeywordSearches: true,
        productLists: { include: { items: true } },
        marketWatch: { include: { events: true, snapshots: true } },
        assistantConversations: {
          include: {
            turns: { select: { prompt: true, answer: true, createdAt: true } },
          },
        },
        exportUsage: { select: { week: true, count: true } },
      },
    })
    res
      .attachment('kazlytics-account.json')
      .type('application/json')
      .send(
        JSON.stringify(
          { exportedAt: new Date().toISOString(), account },
          (_, value) => (typeof value === 'bigint' ? value.toString() : value),
        ),
      )
  }

  @Post('delete')
  @HttpCode(204)
  async remove(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const id = await this.actor(req, 'delete')
    const { email } = input(
      z
        .object({ email: z.email().max(254), confirm: z.literal('DELETE') })
        .strict(),
      body,
    )
    if (email.toLowerCase() !== req.principal.user.email)
      throw problem(
        422,
        'ACCOUNT_CONFIRMATION',
        'Enter the email address of this account.',
      )
    await this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`
        const recent = await tx.session.findFirst({
          where: {
            id: req.principal.sessionId,
            userId: id,
            revokedAt: null,
            createdAt: { gte: new Date(Date.now() - 10 * 60_000) },
          },
          select: { id: true },
        })
        if (!recent)
          throw problem(
            403,
            'ACCOUNT_REAUTH_REQUIRED',
            'Sign out and sign in again before deleting your account.',
          )
        const subscription = await tx.subscription.findUnique({
          where: { userId: id },
        })
        if (
          subscription?.stripeSubscriptionId ||
          (subscription?.checkoutUntil &&
            subscription.checkoutUntil > new Date())
        )
          throw problem(
            409,
            'BILLING_CLOSE_FIRST',
            'Close your subscription or let the checkout expire before deleting the account.',
          )
        if (subscription?.stripeCustomerId)
          await this.billing.verifyAccountCanClose(
            subscription.stripeCustomerId,
          )
        await tx.adminAuditLog.updateMany({
          where: { actorId: id },
          data: { actorId: null },
        })
        await tx.adminAuditLog.updateMany({
          where: { subjectId: id },
          data: { subjectId: null },
        })
        await tx.user.delete({ where: { id } })
      },
      { timeout: 15_000 },
    )
    res.clearCookie(refreshName, cookieOptions(this.config))
  }
}
