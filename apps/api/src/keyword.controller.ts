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
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import {
  keywordScope,
  keywordSearch,
  keywordText,
  normalizeKeyword,
} from '@sellerscope/shared'
import type { Response } from 'express'
import { z } from 'zod'
import { AuthService } from './auth.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { input, problem } from './http.js'
import { KeywordLibraryService } from './keyword-library.js'
import { KeywordsService } from './keywords.service.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'

const name = z.string().trim().min(1).max(80)
const id = (value: string) => input(z.uuid(), value)
const response = <T>(data: T) => ({ data })
const folderInput = z.object({ name }).strict()
const listInput = z
  .object({ name, folderId: z.uuid().nullable().optional() })
  .strict()
const suggestions = keywordScope
  .extend({ q: z.string().max(100).transform(normalizeKeyword).default('') })
  .strict()

@ApiTags('keywords')
@ApiBearerAuth()
@UseGuards(SignedIn)
@Controller()
export class KeywordController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly keywords: KeywordsService,
    private readonly library: KeywordLibraryService,
  ) {}
  private scope(req: AuthenticatedRequest) {
    if (req.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    return req.principal.user.id
  }
  private async limited(
    req: AuthenticatedRequest,
    action: string,
    limit: number,
  ) {
    const userId = req.principal.user.id
    await this.auth.limit('keyword:' + action + ':' + userId, limit, 60)
    return userId
  }
  @Get('keywords/options') async options() {
    return response(await this.keywords.options())
  }
  @Get('keywords/suggest') async suggest(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    await this.limited(req, 'suggest', 90)
    const { q, ...scope } = input(suggestions, query)
    return response(await this.keywords.suggestions(q, scope))
  }
  @Get('keywords/search') async search(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    return response(
      await this.keywords.search(
        await this.limited(req, 'search', 45),
        input(keywordSearch, query),
      ),
    )
  }
  @Get('keywords/export') async csv(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
    @Res() res: Response,
  ) {
    const csv = await this.keywords.export(
      await this.limited(req, 'export', 12),
      input(keywordSearch, query),
    )
    return res
      .status(200)
      .type('text/csv')
      .attachment('sellerscope-keywords.csv')
      .send(csv)
  }
  @Get('keywords/:id') async detail(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
  ) {
    return response(
      await this.keywords.detail(
        await this.limited(req, 'detail', 60),
        id(raw),
      ),
    )
  }
  @Put('keywords/:id/tracking')
  @HttpCode(204)
  async tracking(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    await this.keywords.track(
      this.scope(req),
      id(raw),
      input(z.object({ enabled: z.boolean() }).strict(), body).enabled,
    )
  }
  @Get('keywords/:id/gap') async gap(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Query() query: unknown,
  ) {
    const fields = input(
      z.object({ shopId: z.uuid(), listingId: z.uuid() }).strict(),
      query,
    )
    return response(
      await this.keywords.gap(
        await this.limited(req, 'gap', 45),
        fields.listingId,
        fields.shopId,
        id(raw),
      ),
    )
  }
  @Get('keyword-shop-listings/:id') async shopListings(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
  ) {
    return response(
      await this.keywords.listings(req.principal.user.id, id(raw)),
    )
  }
  @Get('keyword-library') async entries(@Req() req: AuthenticatedRequest) {
    return response(await this.library.library(req.principal.user.id))
  }
  @Post('keyword-folders') async addFolder(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return response(
      await this.library.folder(
        this.scope(req),
        null,
        input(folderInput, body).name,
      ),
    )
  }
  @Patch('keyword-folders/:id') async editFolder(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    return response(
      await this.library.folder(
        this.scope(req),
        id(raw),
        input(folderInput, body).name,
      ),
    )
  }
  @Delete('keyword-folders/:id')
  @HttpCode(204)
  async removeFolder(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
  ) {
    await this.library.deleteFolder(this.scope(req), id(raw))
  }
  @Post('keyword-lists') async addList(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return response(
      await this.library.list(this.scope(req), null, input(listInput, body)),
    )
  }
  @Patch('keyword-lists/:id') async editList(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    return response(
      await this.library.list(
        this.scope(req),
        id(raw),
        input(
          listInput.partial().refine((x) => Object.keys(x).length > 0),
          body,
        ),
      ),
    )
  }
  @Delete('keyword-lists/:id')
  @HttpCode(204)
  async removeList(@Req() req: AuthenticatedRequest, @Param('id') raw: string) {
    await this.library.deleteList(this.scope(req), id(raw))
  }
  @Post('keyword-lists/:id/items')
  @HttpCode(204)
  async addItem(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    await this.library.add(
      this.scope(req),
      id(raw),
      input(z.object({ keywordId: z.uuid() }).strict(), body).keywordId,
    )
  }
  @Post('keyword-lists/:id/bulk') async bulk(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const { keywords, ...scope } = input(
      keywordScope
        .extend({ keywords: z.array(keywordText).min(1).max(30) })
        .strict(),
      body,
    )
    const userId = this.scope(req)
    await this.limited(req, 'bulk', 15)
    return response({
      added: await this.library.bulk(userId, id(raw), keywords, scope),
    })
  }
  @Delete('keyword-lists/:id/items/:keywordId')
  @HttpCode(204)
  async remove(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Param('keywordId') keyword: string,
  ) {
    await this.library.remove(this.scope(req), id(raw), id(keyword))
  }
  @Post('keyword-lists/:id/move')
  @HttpCode(204)
  async move(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const data = input(
      z.object({ keywordId: z.uuid(), destination: z.uuid() }).strict(),
      body,
    )
    await this.library.move(
      this.scope(req),
      id(raw),
      data.keywordId,
      data.destination,
    )
  }
  @Post('saved-keyword-searches') async save(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const data = input(
      z.object({ name, parameters: keywordSearch }).strict(),
      body,
    )
    return response(
      await this.library.save(this.scope(req), data.name, data.parameters),
    )
  }
  @Get('saved-keyword-searches/:id') async rerun(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
  ) {
    return response(
      await this.library.rerun(await this.limited(req, 'search', 45), id(raw)),
    )
  }
  @Patch('saved-keyword-searches/:id')
  @HttpCode(204)
  async renameSearch(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    await this.library.renameSearch(
      this.scope(req),
      id(raw),
      input(folderInput, body).name,
    )
  }

  @Delete('saved-keyword-searches/:id')
  @HttpCode(204)
  async removeSearch(
    @Req() req: AuthenticatedRequest,
    @Param('id') raw: string,
  ) {
    await this.library.deleteSearch(this.scope(req), id(raw))
  }
}
