import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  Inject,
  Module,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import {
  emailFormSchema,
  loginSchema,
  resetSchema,
  signupSchema,
  tokenFormSchema,
} from '@sellerscope/shared'
import type { AuthResult, PublicUser } from '@sellerscope/shared'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { AssistantController } from './assistant.controller.js'
import { AdminOnly } from './admin-only.js'
import { AdminController } from './admin.controller.js'
import { BillingController } from './billing.controller.js'
import { BillingService } from './billing.service.js'
import { SettingsController } from './settings.controller.js'
import { AssistantService } from './assistant.service.js'
import { AssistantTools } from './assistant-tools.js'
import { McpController } from './mcp.controller.js'
import { AuthService } from './auth.service.js'
import { SignedIn } from './signed-in.js'
import type { AuthenticatedRequest } from './signed-in.js'
import { PodController } from './pod.controller.js'
import { PodProvider } from './pod-provider.js'
import { PodService } from './pod.service.js'
import { ProfitController } from './profit.controller.js'
import { ProfitService } from './profit.service.js'
import { PublicController } from './public.controller.js'
import { OptimizerController } from './optimizer.controller.js'
import { OptimizerService } from './optimizer.service.js'
import { WatchService } from './watch.service.js'
import { MarketController } from './market.controller.js'
import { MarketProvider } from './market-provider.js'
import { MarketService } from './market.service.js'
import { KeywordController } from './keyword.controller.js'
import { KeywordProvider } from './keyword-provider.js'
import { KeywordsService } from './keywords.service.js'
import { KeywordLibraryService } from './keyword-library.js'
import { CONFIG, readConfig } from './config.js'
import type { Config } from './config.js'
import { GoogleOAuth, oauthLifetime } from './google.js'
import { input, problem } from './http.js'
import { EtsyClient } from './etsy.js'
import { ShopQueue } from './shop-queue.js'
import { etsyOAuthAge, ShopsService } from './shops.service.js'
import { Cache, Database, Mailer } from './infra.js'
import {
  cookieOptions,
  oauthName,
  readCookie,
  refreshName,
  refreshSeconds,
} from './tokens.js'

const device = (request: Request) =>
  request.get('user-agent')?.slice(0, 200) ?? null
const data = <T>(value: T) => ({ data: value })

@ApiTags('auth')
@Controller('auth')
class AuthController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly google: GoogleOAuth,
    private readonly shops: ShopsService,
  ) {}

  private setRefresh(
    response: Response,
    session: { refresh: string; auth: AuthResult },
  ) {
    response.cookie(refreshName, session.refresh, {
      ...cookieOptions(this.config),
      maxAge: refreshSeconds * 1000,
    })
    return data(session.auth)
  }

  private origin(request: Request) {
    if (request.get('origin') !== this.config.PUBLIC_ORIGIN.origin) {
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    }
  }

  @Get('options')
  options() {
    return data({
      google: this.google.available,
      etsy: this.shops.etsyAvailable,
    })
  }

  @Post('signup')
  @HttpCode(202)
  async signup(@Body() body: unknown, @Req() request: Request) {
    this.origin(request)
    await this.auth.limit('signup:' + request.ip, 12, 3600)
    const { email, password } = input(signupSchema, body)
    await this.auth.signup(email, password)
    return data({ accepted: true })
  }

  @Post('resend-verification')
  @HttpCode(202)
  async resend(@Body() body: unknown, @Req() request: Request) {
    this.origin(request)
    await this.auth.limit('verify-mail:' + request.ip, 12, 3600)
    const { email } = input(emailFormSchema, body)
    await this.auth.limit('verify-mail-to:' + email, 3, 3600)
    await this.auth.sendEmail(email, 'VERIFY_EMAIL')
    return data({ accepted: true })
  }

  @Post('verify-email')
  @HttpCode(204)
  async verifyEmail(@Body() body: unknown, @Req() request: Request) {
    this.origin(request)
    await this.auth.limit('verify:' + request.ip, 30, 900)
    const { token } = input(tokenFormSchema, body)
    await this.auth.redeemEmailToken(token, 'VERIFY_EMAIL')
  }

  @Post('forgot')
  @HttpCode(202)
  async forgot(@Body() body: unknown, @Req() request: Request) {
    this.origin(request)
    await this.auth.limit('forgot:' + request.ip, 12, 3600)
    const { email } = input(emailFormSchema, body)
    await this.auth.limit('forgot-to:' + email, 3, 3600)
    await this.auth.sendEmail(email, 'RESET_PASSWORD')
    return data({ accepted: true })
  }

  @Post('reset')
  @HttpCode(204)
  async reset(@Body() body: unknown, @Req() request: Request) {
    this.origin(request)
    await this.auth.limit('reset:' + request.ip, 20, 900)
    const { token, password } = input(resetSchema, body)
    await this.auth.redeemEmailToken(token, 'RESET_PASSWORD', password)
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.origin(request)
    await this.auth.limit('login:' + request.ip, 40, 900)
    const { email, password } = input(loginSchema, body)
    return this.setRefresh(
      response,
      await this.auth.login(email, password, device(request)),
    )
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.origin(request)
    await this.auth.limit('refresh:' + request.ip, 300, 900)
    try {
      return this.setRefresh(
        response,
        await this.auth.refresh(readCookie(request, refreshName)),
      )
    } catch (error) {
      if (this.auth.isAuthFailure(error))
        response.clearCookie(refreshName, cookieOptions(this.config))
      throw error
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.origin(request)
    await this.auth.logout(readCookie(request, refreshName))
    response.clearCookie(refreshName, cookieOptions(this.config))
  }

  @Post('logout-all')
  @HttpCode(204)
  @UseGuards(SignedIn)
  @ApiBearerAuth()
  async logoutAll(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.origin(request)
    await this.auth.revoke(request.principal.user.id)
    response.clearCookie(refreshName, cookieOptions(this.config))
  }

  @Get('sessions')
  @UseGuards(SignedIn)
  @ApiBearerAuth()
  async sessions(@Req() request: AuthenticatedRequest) {
    return data(
      await this.auth.sessions(
        request.principal.user.id,
        request.principal.sessionId,
      ),
    )
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @UseGuards(SignedIn)
  @ApiBearerAuth()
  async revoke(
    @Param('id') rawId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.origin(request)
    const id = input(z.uuid(), rawId)
    if (!(await this.auth.revoke(request.principal.user.id, id)))
      throw problem(404, 'SESSION_NOT_FOUND', 'This session is unavailable.')
    if (id === request.principal.sessionId)
      response.clearCookie(refreshName, cookieOptions(this.config))
  }

  @Get('google')
  async startGoogle(@Req() request: Request, @Res() response: Response) {
    await this.auth.limit('google:' + request.ip, 30, 900)
    const { url, binding } = await this.google.begin()
    response.cookie(oauthName, binding, {
      ...cookieOptions(this.config, '/api/v1/auth/google/callback'),
      maxAge: oauthLifetime * 1000,
    })
    response.redirect(303, url)
  }

  @Get('google/callback')
  async finishGoogle(@Req() request: Request, @Res() response: Response) {
    response.clearCookie(
      oauthName,
      cookieOptions(this.config, '/api/v1/auth/google/callback'),
    )
    try {
      const identity = await this.google.complete(
        request.query.state,
        request.query.code,
        readCookie(request, oauthName),
      )
      this.setRefresh(
        response,
        await this.auth.oauthLogin(
          identity.subject,
          identity.email,
          identity.authoritative,
          device(request),
        ),
      )
    } catch (error) {
      if (!this.auth.isAuthFailure(error)) throw error
      return response.redirect(303, '/login?error=google')
    }
    return response.redirect(303, '/app')
  }

  @Get('etsy')
  async startEtsy(@Req() request: Request, @Res() response: Response) {
    await this.auth.limit('shop-etsy-login:' + request.ip, 30, 900)
    const { authorizeUrl, binding } = await this.shops.begin(null)
    response.cookie(etsyCookie, binding, {
      ...cookieOptions(this.config, etsyCookiePath),
      maxAge: etsyOAuthAge * 1000,
    })
    return response.redirect(303, authorizeUrl)
  }

  @Get('etsy/callback')
  async callback(@Req() request: Request, @Res() response: Response) {
    response.clearCookie(etsyCookie, cookieOptions(this.config, etsyCookiePath))
    let result
    try {
      result = await this.shops.complete(
        request.query.state,
        request.query.code,
        readCookie(request, etsyCookie),
        readCookie(request, refreshName),
      )
    } catch (error) {
      const output = error instanceof HttpException ? error.getResponse() : null
      const code =
        typeof output === 'object' && output && 'code' in output
          ? String(output.code)
          : 'ETSY_UNAVAILABLE'
      return response.redirect(
        303,
        '/etsy-result?code=' + encodeURIComponent(code),
      )
    }
    if (result.login) {
      const session = await this.auth.startEtsySession(
        result.user,
        device(request),
      )
      this.setRefresh(response, session)
    }
    return response.redirect(
      303,
      result.job ? '/app/shops?connected=' + result.job.shopId : '/app/shops',
    )
  }
}

const etsyCookie = 'sellerscope_etsy'
const etsyCookiePath = '/api/v1/auth/etsy/callback'

@ApiTags('shops')
@Controller('shops')
class ShopsController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly shops: ShopsService,
    private readonly auth: AuthService,
  ) {}

  private checkOrigin(request: Request) {
    if (request.get('origin') !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
  }

  private setBinding(response: Response, binding: string) {
    response.cookie(etsyCookie, binding, {
      ...cookieOptions(this.config, etsyCookiePath),
      maxAge: etsyOAuthAge * 1_000,
    })
  }

  @Get()
  @ApiBearerAuth()
  @UseGuards(SignedIn)
  async list(@Req() request: AuthenticatedRequest) {
    return data(await this.shops.shops(request.principal.user.id))
  }

  @Get(':id')
  @ApiBearerAuth()
  @UseGuards(SignedIn)
  async status(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return data(
      await this.shops.status(request.principal.user.id, input(z.uuid(), id)),
    )
  }

  @Post('connect/demo')
  @HttpCode(202)
  @ApiBearerAuth()
  @UseGuards(SignedIn)
  async demo(@Req() request: AuthenticatedRequest) {
    this.checkOrigin(request)
    await this.auth.limit('shop-demo:' + request.principal.user.id, 30, 900)
    return data(await this.shops.addDemo(request.principal.user.id))
  }

  @Post('connect/etsy')
  @ApiBearerAuth()
  @UseGuards(SignedIn)
  async connect(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.checkOrigin(request)
    await this.auth.limit('shop-etsy:' + request.principal.user.id, 20, 900)
    const { authorizeUrl, binding } = await this.shops.begin({
      userId: request.principal.user.id,
      sessionId: request.principal.sessionId,
    })
    this.setBinding(response, binding)
    return data({ authorizeUrl })
  }

  @Post(':id/sync')
  @HttpCode(202)
  @ApiBearerAuth()
  @UseGuards(SignedIn)
  async sync(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    this.checkOrigin(request)
    await this.auth.limit('shop-sync:' + request.principal.user.id, 30, 900)
    return data(
      await this.shops.sync(request.principal.user.id, input(z.uuid(), id)),
    )
  }

  @Post(':id/disconnect')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(SignedIn)
  async disconnect(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    this.checkOrigin(request)
    const { deleteData } = input(
      z.object({ deleteData: z.boolean() }).strict(),
      body,
    )
    await this.shops.disconnect(
      request.principal.user.id,
      input(z.uuid(), id),
      deleteData,
    )
  }
}

@Controller('health')
class HealthController {
  constructor(
    private readonly db: Database,
    private readonly cache: Cache,
  ) {}
  @Get('live') live() {
    return data({ status: 'ok' })
  }
  @Get('ready') async ready() {
    try {
      await Promise.all([this.db.$queryRaw`SELECT 1`, this.cache.ping()])
    } catch {
      throw problem(503, 'NOT_READY', 'Dependencies are unavailable.')
    }
    return data({ status: 'ready' })
  }
}

@ApiTags('account')
@Controller()
class AccountController {
  @Get('account')
  @UseGuards(SignedIn)
  @ApiBearerAuth()
  account(@Req() request: AuthenticatedRequest): { data: PublicUser } {
    return data(request.principal.user)
  }

  @Get('admin/status')
  @UseGuards(SignedIn, AdminOnly)
  @ApiBearerAuth()
  admin() {
    return data({ status: 'ok' })
  }
}

@Module({
  controllers: [
    AuthController,
    HealthController,
    AccountController,
    ShopsController,
    KeywordController,
    MarketController,
    OptimizerController,
    PublicController,
    ProfitController,
    PodController,
    AssistantController,
    McpController,
    BillingController,
    AdminController,
    SettingsController,
  ],
  providers: [
    { provide: CONFIG, useFactory: () => readConfig() },
    Database,
    Cache,
    Mailer,
    AuthService,
    GoogleOAuth,
    EtsyClient,
    ShopQueue,
    ShopsService,
    KeywordProvider,
    KeywordsService,
    KeywordLibraryService,
    MarketProvider,
    MarketService,
    OptimizerService,
    ProfitService,
    PodProvider,
    PodService,
    WatchService,
    AssistantService,
    AssistantTools,
    BillingService,
    SignedIn,
    AdminOnly,
  ],
})
export class AppModule {}
