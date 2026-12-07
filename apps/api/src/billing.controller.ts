import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import { billingIntervals, paidPlans } from '@sellerscope/shared'
import type { Request } from 'express'
import { z } from 'zod'
import { AuthService } from './auth.service.js'
import { BillingService } from './billing.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'

const offer = z
  .object({ plan: z.enum(paidPlans), interval: z.enum(billingIntervals) })
  .strict()

@Controller('billing')
export class BillingController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly billing: BillingService,
  ) {}

  private async write(req: AuthenticatedRequest) {
    if (req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    const id = req.principal.user.id
    await this.auth.limit('billing:' + id, 10, 60)
    return id
  }

  @Get('catalog')
  async catalog(@Req() req: Request) {
    await this.auth.limit('billing:catalog:' + req.ip, 90, 60)
    return { data: await this.billing.catalog() }
  }

  @Get('usage')
  @UseGuards(SignedIn)
  async usage(@Req() req: AuthenticatedRequest) {
    return { data: await this.billing.usage(req.principal.user.id) }
  }

  @Post('checkout')
  @UseGuards(SignedIn)
  async checkout(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const { plan, interval } = input(offer, body)
    return {
      data: await this.billing.checkout(await this.write(req), plan, interval),
    }
  }

  @Post('portal')
  @UseGuards(SignedIn)
  async portal(@Req() req: AuthenticatedRequest) {
    return { data: await this.billing.portal(await this.write(req)) }
  }

  @Post('webhook')
  @HttpCode(204)
  async webhook(
    @Body() body: unknown,
    @Headers('stripe-signature') signature?: string,
  ) {
    await this.billing.webhook(body, signature)
  }
}
