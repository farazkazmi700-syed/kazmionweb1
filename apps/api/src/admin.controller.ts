import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { planNames } from '@sellerscope/shared'
import { z } from 'zod'
import { AdminOnly } from './admin-only.js'
import { AuthService } from './auth.service.js'
import { BillingService } from './billing.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { effectivePlan, entitlementSelect } from './entitlements.js'
import { featureFlags } from './feature-flags.js'
import { input, problem } from './http.js'
import { Cache, Database } from './infra.js'
import { ShopQueue } from './shop-queue.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'

@Controller('admin')
@UseGuards(SignedIn, AdminOnly)
export class AdminController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly db: Database,
    private readonly redis: Cache,
    private readonly queue: ShopQueue,
    private readonly billing: BillingService,
  ) {}

  private async actor(req: AuthenticatedRequest, write = false) {
    if (write && req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    const id = req.principal.user.id
    await this.auth.limit('admin:' + id, 45, 60)
    return id
  }

  @Get('users')
  async users(@Req() req: AuthenticatedRequest, @Query() query: unknown) {
    await this.actor(req)
    const { q } = input(
      z.object({ q: z.string().trim().min(2).max(120) }).strict(),
      query,
    )
    const rows = await this.db.user.findMany({
      where: { email: { contains: q, mode: 'insensitive' } },
      select: { id: true, email: true, role: true, ...entitlementSelect },
      orderBy: { email: 'asc' },
      take: 25,
    })
    return {
      data: rows.map((user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        planOverride: user.planOverride,
        plan: effectivePlan(user),
      })),
    }
  }

  @Patch('users/:id/plan')
  @HttpCode(204)
  async override(
    @Req() req: AuthenticatedRequest,
    @Param('id') rawId: string,
    @Body() body: unknown,
  ) {
    const actorId = await this.actor(req, true)
    const id = input(z.uuid(), rawId)
    const { plan } = input(
      z.object({ plan: z.enum(planNames).nullable() }).strict(),
      body,
    )
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`
      const user = await tx.user.findUnique({
        where: { id },
        select: { planOverride: true },
      })
      if (!user)
        throw problem(404, 'ADMIN_USER', 'This account is unavailable.')
      if (user.planOverride === plan) return
      await tx.user.update({ where: { id }, data: { planOverride: plan } })
      await tx.adminAuditLog.create({
        data: {
          actorId,
          subjectId: id,
          action: 'PLAN_OVERRIDE',
          detail: (user.planOverride ?? 'none') + ' → ' + (plan ?? 'none'),
        },
      })
    })
  }

  @Get('operations')
  async operations(@Req() req: AuthenticatedRequest) {
    await this.actor(req)
    const [database, redis, queue, rows, stripe, etsy] = await Promise.all([
      this.db.$queryRaw`SELECT 1`.then(
        () => 'ready',
        () => 'unavailable',
      ),
      this.redis.ping().then(
        () => 'ready',
        () => 'unavailable',
      ),
      this.queue.queue
        .getJobCounts('waiting', 'active', 'delayed', 'failed')
        .catch(() => null),
      this.db.featureFlag.findMany({ select: { key: true, enabled: true } }),
      this.config.STRIPE_SECRET_KEY
        ? this.billing.catalog().then(
            ({ offers }) =>
              offers.length === 6
                ? 'Price catalog reachable'
                : 'Price catalog incomplete',
            () => 'Price catalog unavailable',
          )
        : 'Unavailable',
      this.db.shop.aggregate({
        where: { provider: 'ETSY', status: 'ACTIVE' },
        _max: { lastSyncedAt: true },
      }),
    ])
    return {
      data: {
        database,
        redis,
        queue,
        providers: {
          Etsy: etsy._max.lastSyncedAt
            ? 'Last successful sync ' + etsy._max.lastSyncedAt.toISOString()
            : this.config.ETSY_KEYSTRING
              ? 'Configured'
              : 'Unavailable',
          OpenAI: this.config.SELLERSCOPE_OPENAI_API_KEY
            ? 'Configured'
            : 'Unavailable',
          Stripe: stripe,
          Google: this.config.GOOGLE_CLIENT_ID ? 'Configured' : 'Unavailable',
        },
        flags: {
          ...featureFlags,
          ...Object.fromEntries(rows.map(({ key, enabled }) => [key, enabled])),
        },
      },
    }
  }

  @Patch('flags/:key')
  @HttpCode(204)
  async flag(
    @Req() req: AuthenticatedRequest,
    @Param('key') rawKey: string,
    @Body() body: unknown,
  ) {
    const actorId = await this.actor(req, true)
    const key = input(z.enum(['paid_checkout', 'seller_assistant']), rawKey)
    const { enabled } = input(z.object({ enabled: z.boolean() }).strict(), body)
    await this.db.$transaction(async (tx) => {
      await tx.featureFlag.upsert({
        where: { key },
        update: { enabled },
        create: { key, enabled },
      })
      await tx.adminAuditLog.create({
        data: { actorId, action: 'FEATURE_FLAG', detail: key + '=' + enabled },
      })
    })
  }

  @Get('audit')
  async audit(@Req() req: AuthenticatedRequest) {
    await this.actor(req)
    return {
      data: await this.db.adminAuditLog.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
    }
  }
}
