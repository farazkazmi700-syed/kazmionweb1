import { createHash } from 'node:crypto'
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
} from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AuthService } from './auth.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import { Cache, Mailer } from './infra.js'

const message = z
  .object({
    email: z.email().max(254),
    topic: z.enum(['support', 'feedback', 'privacy']),
    message: z.string().trim().min(10).max(1500),
    website: z.string().max(100).optional(),
    challenge: z.string().max(2048).optional(),
  })
  .strict()
const challengeResult = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
})

@Controller('public')
export class PublicController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly cache: Cache,
    private readonly mailer: Mailer,
  ) {}

  @Get('options')
  options() {
    return {
      data: {
        contact: Boolean(this.config.SUPPORT_EMAIL),
        turnstileSiteKey: this.config.SUPPORT_EMAIL
          ? (this.config.TURNSTILE_SITE_KEY ?? null)
          : null,
      },
    }
  }

  @Post('contact')
  @HttpCode(202)
  async contact(@Req() req: Request, @Body() raw: unknown) {
    if (req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    await this.auth.limit('public-contact:' + req.ip, 6, 3_600)
    const value = input(message, raw)
    if (value.website) return { data: { accepted: true } }
    const to = this.config.SUPPORT_EMAIL
    if (!to)
      throw problem(
        503,
        'CONTACT_DISABLED',
        'The support form is currently unavailable.',
      )
    if (this.config.TURNSTILE_SECRET_KEY) {
      const denied = () =>
        problem(
          422,
          'CONTACT_CHALLENGE',
          'Complete the verification and try again.',
        )
      if (!value.challenge) throw denied()
      const verification = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(5_000),
          body: new URLSearchParams({
            secret: this.config.TURNSTILE_SECRET_KEY,
            response: value.challenge,
          }),
        },
      )
        .then((result) => (result.ok ? result.json() : null))
        .catch(() => null)
      const checked = challengeResult.safeParse(verification)
      if (
        !checked.success ||
        !checked.data.success ||
        checked.data.action !== 'contact' ||
        checked.data.hostname !== this.config.PUBLIC_ORIGIN.hostname
      )
        throw denied()
    }
    const key =
      'contact:dedup:' +
      createHash('sha256')
        .update(
          JSON.stringify([
            value.email.toLowerCase(),
            value.topic,
            value.message,
          ]),
        )
        .digest('hex')
    if (!(await this.cache.set(key, '1', 'EX', 90, 'NX')))
      return { data: { accepted: true } }
    try {
      await this.mailer.sendSupport(to, value.email, value.topic, value.message)
    } catch {
      await this.cache.del(key).catch(() => undefined)
      throw problem(
        503,
        'CONTACT_UNAVAILABLE',
        'Your message could not be sent. Try again shortly.',
      )
    }
    return { data: { accepted: true } }
  }
}
