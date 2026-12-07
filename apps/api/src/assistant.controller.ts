import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { assistantTools } from '@sellerscope/shared'
import type { AssistantEvent } from '@sellerscope/shared'
import type { Response } from 'express'
import { z } from 'zod'
import { assistantPrompt, AssistantService } from './assistant.service.js'
import { AuthService } from './auth.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import { Database } from './infra.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'
import { newToken, tokenHash } from './tokens.js'

const data = <T>(value: T) => ({ data: value })
const uid = (req: AuthenticatedRequest) => req.principal.user.id
const idOf = (id: string) => input(z.uuid(), id)
const label = z.string().trim().min(1).max(80)
const tokenInput = z
  .object({
    label,
    scopes: z.array(z.enum(assistantTools)).min(1).max(assistantTools.length),
  })
  .strict()
const tokenView = {
  id: true,
  label: true,
  scopes: true,
  expiresAt: true,
} as const
const activeToken = (userId: string) => ({
  userId,
  revokedAt: null,
  expiresAt: { gt: new Date() },
})

export function assistantError(error: unknown) {
  if (error instanceof HttpException && error.getStatus() < 500) {
    const parsed = z
      .object({ message: z.string() })
      .safeParse(error.getResponse())
    if (parsed.success) return parsed.data.message
  }
  return 'The request could not be completed. Try again shortly.'
}

@Controller('assistant')
@UseGuards(SignedIn)
export class AssistantController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly assistant: AssistantService,
    private readonly db: Database,
  ) {}

  private async write(req: AuthenticatedRequest, group: string) {
    if (req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    const owner = uid(req)
    await this.auth.limit('assistant:' + group + ':' + owner, 20, 60)
    return owner
  }

  @Get('conversations')
  async conversations(@Req() req: AuthenticatedRequest) {
    return data(await this.assistant.list(uid(req)))
  }

  @Post('conversations')
  async create(@Req() req: AuthenticatedRequest) {
    return data(
      await this.assistant.create(await this.write(req, 'conversation')),
    )
  }

  @Get('conversations/:id')
  async conversation(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return data(await this.assistant.detail(uid(req), idOf(id)))
  }

  @Patch('conversations/:id')
  @HttpCode(204)
  async rename(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() raw: unknown,
  ) {
    const { title } = input(z.object({ title: label }).strict(), raw)
    await this.assistant.rename(
      await this.write(req, 'conversation'),
      idOf(id),
      title,
    )
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  async remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.assistant.remove(await this.write(req, 'conversation'), idOf(id))
  }

  @Post('conversations/:id/turns')
  async stream(
    @Req() req: AuthenticatedRequest,
    @Param('id') rawId: string,
    @Body() raw: unknown,
    @Res() res: Response,
  ) {
    const owner = await this.write(req, 'turn')
    const id = idOf(rawId)
    const body = input(assistantPrompt, raw)
    const send = (event: AssistantEvent) => {
      if (res.destroyed || res.writableEnded) return false
      res.write(JSON.stringify(event) + '\n')
      return true
    }
    res.status(200).set({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'X-Accel-Buffering': 'no',
    })
    try {
      const turn = await this.assistant.reply(owner, id, body, send)
      if (turn) send({ type: 'turn', turn })
    } catch (error) {
      if (!res.headersSent && !res.destroyed) throw error
      send({ type: 'error', message: assistantError(error) })
    } finally {
      if (res.headersSent && !res.destroyed) res.end()
    }
  }

  @Get('connections')
  async connections(@Req() req: AuthenticatedRequest) {
    return data(
      await this.db.apiToken.findMany({
        where: activeToken(uid(req)),
        select: tokenView,
        orderBy: { createdAt: 'desc' },
      }),
    )
  }

  @Post('connections')
  async connect(@Req() req: AuthenticatedRequest, @Body() raw: unknown) {
    const owner = await this.write(req, 'connection')
    const draft = input(tokenInput, raw)
    const token = 'kz_mcp_' + newToken()
    const connection = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${owner}::uuid FOR UPDATE`
      if ((await tx.apiToken.count({ where: activeToken(owner) })) >= 10)
        throw problem(
          409,
          'TOKEN_LIMIT',
          'Revoke an existing token before creating a new one.',
        )
      return tx.apiToken.create({
        data: {
          userId: owner,
          label: draft.label,
          scopes: [...new Set(draft.scopes)],
          tokenHash: tokenHash(token),
          expiresAt: new Date(Date.now() + 90 * 86_400_000),
        },
        select: tokenView,
      })
    })
    return data({ ...connection, token })
  }

  @Delete('connections/:id')
  @HttpCode(204)
  async revoke(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    const owner = await this.write(req, 'connection')
    const result = await this.db.apiToken.updateMany({
      where: { id: idOf(id), userId: owner, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    if (!result.count)
      throw problem(404, 'TOKEN_NOT_FOUND', 'This token is unavailable.')
  }
}
