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
import { marketId, productSearch, shopSearch } from '@sellerscope/shared'
import { z } from 'zod'
import { AuthService } from './auth.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import { MarketService } from './market.service.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'

const response = <T>(data: T) => ({ data })
const uuid = (value: string) => input(z.uuid(), value)
const item = (value: string) => input(marketId, value)
const compare = z
  .object({
    ids: z
      .string()
      .max(170)
      .transform((value) => value.split(','))
      .pipe(
        z
          .array(marketId)
          .min(2)
          .max(4)
          .refine((ids) => new Set(ids).size === ids.length, {
            message: 'Choose different listings',
          }),
      ),
  })
  .strict()

@ApiTags('market-research')
@ApiBearerAuth()
@UseGuards(SignedIn)
@Controller()
export class MarketController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly market: MarketService,
  ) {}
  private write(req: AuthenticatedRequest) {
    if (req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    return req.principal.user.id
  }
  private async limited(req: AuthenticatedRequest, action: string) {
    const id = req.principal.user.id
    await this.auth.limit('market:' + action + ':' + id, 45, 60)
    return id
  }
  @Get('market/options') async options() {
    return response(await this.market.options())
  }
  @Get('products/search') async products(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    return response(
      await this.market.products(
        await this.limited(req, 'product-search'),
        input(productSearch, query),
      ),
    )
  }
  @Get('products/compare') async compare(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    return response(
      await this.market.compare(
        await this.limited(req, 'compare'),
        input(compare, query).ids,
      ),
    )
  }
  @Get('products/opportunities') async opportunities(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    return response(
      await this.market.opportunities(
        await this.limited(req, 'opportunity'),
        input(z.object({ shopId: z.uuid() }).strict(), query).shopId,
      ),
    )
  }
  @Get('products/:id') async product(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return response(
      await this.market.product(await this.limited(req, 'product'), item(id)),
    )
  }
  @Get('market-shops/search') async shops(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    return response(
      await this.market.shops(
        await this.limited(req, 'shop-search'),
        input(shopSearch, query),
      ),
    )
  }
  @Get('market-shops/:id') async shop(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return response(
      await this.market.shop(await this.limited(req, 'shop'), item(id)),
    )
  }
  @Get('market-shops/:id/performance') async performance(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return response(
      await this.market.performance(
        await this.limited(req, 'performance'),
        item(id),
      ),
    )
  }
  @Get('market/library') async library(@Req() req: AuthenticatedRequest) {
    return response(await this.market.library(req.principal.user.id))
  }
  @Post('product-lists') async create(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return response(
      await this.market.createList(
        this.write(req),
        input(
          z.object({ name: z.string().trim().min(1).max(80) }).strict(),
          body,
        ).name,
      ),
    )
  }
  @Delete('product-lists/:id')
  @HttpCode(204)
  async delete(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.market.deleteList(this.write(req), uuid(id))
  }
  @Post('product-lists/:id/items')
  @HttpCode(204)
  async save(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    await this.market.save(
      this.write(req),
      uuid(id),
      input(z.object({ productId: marketId }).strict(), body).productId,
    )
  }
  @Delete('product-lists/:id/items/:productId')
  @HttpCode(204)
  async remove(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('productId') productId: string,
  ) {
    await this.market.remove(this.write(req), uuid(id), item(productId))
  }
  @Post('market/watch/:id')
  @HttpCode(204)
  async watch(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.market.watch(this.write(req), item(id))
  }
  @Delete('market/watch/:id')
  @HttpCode(204)
  async unwatch(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.market.unwatch(this.write(req), item(id))
  }
}
