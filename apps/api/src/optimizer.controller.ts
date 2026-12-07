import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { marketId, watchTypes } from '@sellerscope/shared'
import { z } from 'zod'
import { AuthService } from './auth.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import {
  OptimizerService,
  optimizeRequest,
  rewriteRequest,
} from './optimizer.service.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'
import { WatchService } from './watch.service.js'

const data = <T>(value: T) => ({ data: value })
const uid = (req: AuthenticatedRequest) => req.principal.user.id
const watchInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('KEYWORD'), targetId: z.uuid() }).strict(),
  z.object({ kind: z.literal('PRODUCT'), targetId: marketId }).strict(),
  z.object({ kind: z.literal('SHOP'), targetId: marketId }).strict(),
])
const feedInput = z
  .object({
    watchId: z.uuid().optional(),
    type: z.enum(watchTypes).optional(),
    cursor: z.uuid().optional(),
  })
  .strict()
const settings = z.object({ inApp: z.boolean(), email: z.boolean() }).strict()

@ApiTags('optimizer and watch')
@ApiBearerAuth()
@UseGuards(SignedIn)
@Controller()
export class OptimizerController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly optimizer: OptimizerService,
    private readonly watch: WatchService,
  ) {}

  private async write(req: AuthenticatedRequest, action: string, maximum = 45) {
    if (req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    const id = uid(req)
    await this.auth.limit('phase5:' + action + ':' + id, maximum, 60)
    return id
  }

  @Get('optimizer/credits')
  async credits(@Req() req: AuthenticatedRequest) {
    return data(await this.optimizer.credits(uid(req)))
  }

  @Post('optimizer/analyze')
  @HttpCode(200)
  async analyze(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return data(
      await this.optimizer.analyze(
        await this.write(req, 'analyze', 20),
        input(optimizeRequest, body),
      ),
    )
  }

  @Post('optimizer/rewrite')
  @HttpCode(200)
  async rewrite(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return data(
      await this.optimizer.rewrite(
        await this.write(req, 'rewrite', 15),
        input(rewriteRequest, body),
      ),
    )
  }

  @Get('watch/items')
  async items(@Req() req: AuthenticatedRequest) {
    return data(await this.watch.items(uid(req)))
  }

  @Post('watch/items')
  async add(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const id = await this.write(req, 'add')
    const { kind, targetId } = input(watchInput, body)
    return data(await this.watch.add(id, kind, targetId))
  }

  @Patch('watch/items/:id')
  @HttpCode(204)
  async settings(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    await this.watch.settings(
      await this.write(req, 'settings'),
      input(z.uuid(), id),
      input(settings, body),
    )
  }

  @Delete('watch/items/:id')
  @HttpCode(204)
  async remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.watch.remove(
      await this.write(req, 'remove'),
      input(z.uuid(), id),
    )
  }

  @Get('watch/feed')
  async feed(@Req() req: AuthenticatedRequest, @Query() query: unknown) {
    return data(await this.watch.feed(uid(req), input(feedInput, query)))
  }

  @Get('watch/items/:id/trend')
  async trend(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return data(await this.watch.trend(uid(req), input(z.uuid(), id)))
  }

  @Get('watch/alerts')
  async unread(@Req() req: AuthenticatedRequest) {
    return data({ count: await this.watch.unread(uid(req)) })
  }

  @Post('watch/alerts/read')
  @HttpCode(204)
  async read(@Req() req: AuthenticatedRequest) {
    await this.watch.readAlerts(await this.write(req, 'read'))
  }

  @Post('watch/demo/advance')
  @HttpCode(204)
  async advance(@Req() req: AuthenticatedRequest) {
    await this.watch.advance(await this.write(req, 'advance', 5))
  }
}
