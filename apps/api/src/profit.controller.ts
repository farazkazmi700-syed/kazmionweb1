import { Readable } from 'node:stream'
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { FileInterceptor } from '@nestjs/platform-express'
import { listingCostSchema, profitRangeSchema } from '@sellerscope/shared'
import { z } from 'zod'
import { AuthService } from './auth.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import { ProfitService } from './profit.service.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'

const uid = (req: AuthenticatedRequest) => req.principal.user.id
const envelope = <T>(data: T) => ({ data })
const shopQuery = z.object({ shopId: z.uuid() }).strict()

@ApiTags('profit')
@ApiBearerAuth()
@Controller('profit')
@UseGuards(SignedIn)
export class ProfitController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly limits: AuthService,
    private readonly profit: ProfitService,
  ) {}

  private async actor(
    req: AuthenticatedRequest,
    action: string,
    write = false,
  ) {
    if (write && req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    const owner = uid(req)
    await this.limits.limit(
      'profit:' + action + ':' + owner,
      write ? 20 : 30,
      60,
    )
    return owner
  }

  @Get('summary')
  async summary(@Req() req: AuthenticatedRequest, @Query() query: unknown) {
    return envelope(
      await this.profit.report(
        await this.actor(req, 'report'),
        input(profitRangeSchema, query),
      ),
    )
  }

  @Get('orders')
  async orders(@Req() req: AuthenticatedRequest, @Query() query: unknown) {
    const { cursor, ...range } = input(
      profitRangeSchema.extend({ cursor: z.uuid() }),
      query,
    )
    return envelope(
      await this.profit.orderHistory(
        await this.actor(req, 'report'),
        range,
        cursor,
      ),
    )
  }

  @Get('ads')
  async ads(@Req() req: AuthenticatedRequest, @Query() query: unknown) {
    return envelope(
      await this.profit.ads(
        await this.actor(req, 'report'),
        input(profitRangeSchema, query),
      ),
    )
  }

  @Get('export')
  async export(@Req() req: AuthenticatedRequest, @Query() query: unknown) {
    const csv = await this.profit.csv(
      await this.actor(req, 'export'),
      input(profitRangeSchema, query),
    )
    return new StreamableFile(Readable.from(csv), {
      type: 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="kazlytics-orders.csv"',
    })
  }

  @Get('costs/listings')
  async listings(@Req() req: AuthenticatedRequest, @Query() query: unknown) {
    const { shopId, q } = input(
      shopQuery.extend({ q: z.string().trim().max(100).default('') }),
      query,
    )
    return envelope(
      await this.profit.listCostListings(
        await this.actor(req, 'listings'),
        shopId,
        q,
      ),
    )
  }

  @Get('costs/template')
  template() {
    return new StreamableFile(Buffer.from(this.profit.template()), {
      type: 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="kazlytics-costs-template.csv"',
    })
  }

  @Put('costs/:listingId')
  @HttpCode(204)
  async setCost(
    @Req() req: AuthenticatedRequest,
    @Param('listingId') rawId: string,
    @Query() query: unknown,
    @Body() body: unknown,
  ) {
    const { shopId } = input(shopQuery, query)
    await this.profit.setCost(
      await this.actor(req, 'write', true),
      shopId,
      input(z.uuid(), rawId),
      input(listingCostSchema, body),
    )
  }

  @Post('costs/upload')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 64 * 1024, files: 1, fields: 0, parts: 2 },
    }),
  )
  async upload(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const { shopId } = input(shopQuery, query)
    const userId = await this.actor(req, 'write', true)
    if (!file?.buffer.length)
      throw problem(422, 'COST_CSV_FILE', 'Choose a CSV file.')
    return envelope(await this.profit.importCosts(userId, shopId, file.buffer))
  }
}
