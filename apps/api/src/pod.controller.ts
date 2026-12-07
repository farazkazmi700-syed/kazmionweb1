import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { podConnectSchema } from '@sellerscope/shared'
import { z } from 'zod'
import { AuthService } from './auth.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import { PodService } from './pod.service.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'

@ApiTags('fulfillment')
@ApiBearerAuth()
@Controller('pod')
@UseGuards(SignedIn)
export class PodController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly pod: PodService,
  ) {}
  private async owner(req: AuthenticatedRequest, action: string) {
    if (req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    const userId = req.principal.user.id
    await this.auth.limit('pod:' + action + ':' + userId, 10, 60)
    return userId
  }

  @Get()
  async list(@Req() req: AuthenticatedRequest, @Query() query: unknown) {
    const { shopId } = input(z.object({ shopId: z.uuid() }).strict(), query)
    return { data: await this.pod.connections(req.principal.user.id, shopId) }
  }

  @Post('connect')
  async connect(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return {
      data: await this.pod.connect(
        await this.owner(req, 'connect'),
        input(podConnectSchema, body),
      ),
    }
  }

  @Post(':id/sync')
  @HttpCode(200)
  async sync(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return {
      data: await this.pod.sync(
        await this.owner(req, 'sync'),
        input(z.uuid(), id),
      ),
    }
  }

  @Delete(':id')
  @HttpCode(204)
  async disconnect(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.pod.disconnect(
      await this.owner(req, 'disconnect'),
      input(z.uuid(), id),
    )
  }
}
