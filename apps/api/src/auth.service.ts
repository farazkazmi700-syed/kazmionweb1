import { HttpException, Inject, Injectable, Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Role, TokenPurpose, User } from '@prisma/client'
import type { AuthResult, PublicUser } from '@sellerscope/shared'
import { verify } from 'argon2'
import { jwtVerify, SignJWT } from 'jose'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { problem } from './http.js'
import { Cache, Database, Mailer } from './infra.js'
import {
  accessSeconds,
  hashPassword,
  newToken,
  refreshSeconds,
  tokenHash,
  validToken,
} from './tokens.js'

const invalidSession = () =>
  problem(401, 'INVALID_SESSION', 'Sign in to continue.')
const badLogin = () =>
  problem(401, 'INVALID_LOGIN', 'Check your email and password.')
const invalidEmailToken = () =>
  problem(422, 'INVALID_LINK', 'This link has expired or already been used.')
const selectUser = { id: true, email: true, role: true } as const
const expiresIn = (seconds: number) => new Date(Date.now() + seconds * 1000)
const knownUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002'

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)
  private readonly secret: Uint8Array
  private readonly dummyHash = hashPassword(newToken())

  constructor(
    @Inject(CONFIG) config: Config,
    private readonly db: Database,
    private readonly cache: Cache,
    private readonly mailer: Mailer,
  ) {
    this.secret = new TextEncoder().encode(config.JWT_SECRET)
  }

  async limit(key: string, max: number, seconds: number) {
    await this.limitBucket('auth:limit:' + tokenHash(key), max, seconds)
  }

  private async limitBucket(key: string, max: number, seconds: number) {
    if ((await this.cache.count(key, seconds)) <= max) return
    const remaining = await this.cache.ttl(key)
    throw Object.assign(
      problem(429, 'TRY_LATER', 'Too many attempts. Try again later.'),
      { retryAfter: Math.max(1, remaining) },
    )
  }

  async signup(email: string, password: string) {
    const passwordHash = await hashPassword(password)
    let user: User
    try {
      user = await this.db.user.create({ data: { email, passwordHash } })
    } catch (error) {
      if (knownUniqueViolation(error)) return
      throw error
    }
    await this.sendLink(user, 'VERIFY_EMAIL')
  }

  async sendEmail(email: string, purpose: TokenPurpose) {
    const user = await this.db.user.findUnique({ where: { email } })
    if (
      !user ||
      (purpose === 'VERIFY_EMAIL' && user.emailVerifiedAt) ||
      (purpose === 'RESET_PASSWORD' &&
        (!user.emailVerifiedAt || !user.passwordHash))
    )
      return
    await this.sendLink(user, purpose)
  }

  private async sendLink(user: User, purpose: TokenPurpose) {
    const token = newToken()
    const row = await this.db.authToken.create({
      data: {
        userId: user.id,
        tokenHash: tokenHash(token),
        purpose,
        expiresAt: expiresIn(purpose === 'VERIFY_EMAIL' ? 24 * 3600 : 30 * 60),
      },
    })
    try {
      await this.mailer.send(
        user.email,
        purpose === 'VERIFY_EMAIL' ? 'verify-email' : 'reset-password',
        token,
      )
    } catch {
      await this.db.authToken.deleteMany({ where: { id: row.id } })
      this.logger.warn('Account email delivery failed')
    }
  }

  async redeemEmailToken(
    token: string,
    purpose: TokenPurpose,
    password?: string,
  ) {
    const digest = tokenHash(token)
    const passwordHash =
      password === undefined ? undefined : await hashPassword(password)
    await this.db.$transaction(async (transaction) => {
      const row = await transaction.authToken.findUnique({
        where: { tokenHash: digest },
      })
      if (
        !row ||
        row.purpose !== purpose ||
        row.consumedAt ||
        row.expiresAt <= new Date()
      )
        throw invalidEmailToken()
      await this.lockUser(transaction, row.userId)
      const now = new Date()
      const claimed = await transaction.authToken.updateMany({
        where: { id: row.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      })
      if (claimed.count !== 1) throw invalidEmailToken()
      await transaction.authToken.updateMany({
        where: { userId: row.userId, purpose, consumedAt: null },
        data: { consumedAt: now },
      })
      if (purpose === 'VERIFY_EMAIL') {
        await transaction.user.update({
          where: { id: row.userId },
          data: { emailVerifiedAt: now },
        })
      } else {
        await transaction.user.update({
          where: { id: row.userId },
          data: { passwordHash },
        })
        await transaction.session.updateMany({
          where: { userId: row.userId, revokedAt: null },
          data: { revokedAt: now },
        })
      }
    })
  }

  async login(email: string, password: string, deviceLabel: string | null) {
    const attemptKey = 'auth:login:' + tokenHash(email)
    await this.limitBucket(attemptKey, 5, 15 * 60)
    const user = await this.db.user.findUnique({ where: { email } })
    if (
      !(await verify(user?.passwordHash ?? (await this.dummyHash), password)) ||
      !user?.passwordHash
    ) {
      throw badLogin()
    }
    if (!user.emailVerifiedAt)
      throw problem(
        403,
        'EMAIL_UNVERIFIED',
        'Verify your email before signing in.',
      )
    await this.cache.del(attemptKey)
    return this.startSession(user, deviceLabel, user.passwordHash)
  }

  async oauthLogin(
    subject: string,
    email: string,
    authoritative: boolean,
    deviceLabel: string | null,
  ) {
    const key = { provider: 'GOOGLE' as const, subject }
    const registered = await this.db.account.findUnique({
      where: { provider_subject: key },
      include: { user: true },
    })
    if (registered) return this.startSession(registered.user, deviceLabel)
    if (!authoritative)
      throw problem(
        401,
        'OAUTH_FAILED',
        'Use email sign-in to verify this address.',
      )
    let user: User
    try {
      user = await this.db.$transaction(async (transaction) => {
        const account = await transaction.user.upsert({
          where: { email },
          create: { email, emailVerifiedAt: new Date() },
          update: {},
        })
        await this.lockUser(transaction, account.id)
        if (
          !account.emailVerifiedAt &&
          (await transaction.account.count({
            where: { userId: account.id, provider: 'ETSY' },
          }))
        )
          throw problem(
            401,
            'OAUTH_FAILED',
            'Use the original sign-in method for this account.',
          )
        // An unverified local password may belong to someone who pre-registered this address.
        const verified = account.emailVerifiedAt
          ? account
          : await transaction.user.update({
              where: { id: account.id },
              data: { emailVerifiedAt: new Date(), passwordHash: null },
            })
        if (!account.emailVerifiedAt) {
          await transaction.authToken.deleteMany({
            where: { userId: account.id },
          })
        }
        await transaction.account.create({
          data: { ...key, userId: account.id, scopes: ['openid', 'email'] },
        })
        return verified
      })
    } catch (error) {
      if (!knownUniqueViolation(error)) throw error
      const winner = await this.db.account.findUnique({
        where: { provider_subject: key },
        include: { user: true },
      })
      if (!winner) throw error
      user = winner.user
    }
    return this.startSession(user, deviceLabel)
  }

  async startEtsySession(user: User, deviceLabel: string | null) {
    return this.startSession(user, deviceLabel)
  }

  private async lockUser(db: Prisma.TransactionClient, id: string) {
    await db.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`
  }

  private async startSession(
    user: User,
    deviceLabel: string | null,
    expectedPasswordHash?: string,
  ) {
    const refresh = newToken()
    const session = await this.db.$transaction(async (transaction) => {
      await this.lockUser(transaction, user.id)
      const latest = await transaction.user.findUnique({
        where: { id: user.id },
      })
      if (
        !latest ||
        (expectedPasswordHash && latest.passwordHash !== expectedPasswordHash)
      )
        throw badLogin()
      return transaction.session.create({
        data: {
          userId: user.id,
          refreshHash: tokenHash(refresh),
          expiresAt: expiresIn(refreshSeconds),
          deviceLabel,
        },
        include: { user: { select: selectUser } },
      })
    })
    return { refresh, auth: await this.sign(session.user, session.id) }
  }

  async refresh(token: string) {
    if (!validToken(token)) throw invalidSession()
    const digest = tokenHash(token)
    const refresh = newToken()
    const session = await this.db.$transaction(async (transaction) => {
      const current = await transaction.session.findUnique({
        where: { refreshHash: digest },
        include: { user: { select: selectUser } },
      })
      const now = new Date()
      if (current && !current.revokedAt && current.expiresAt > now) {
        const replaced = await transaction.session.updateMany({
          where: {
            id: current.id,
            refreshHash: digest,
            revokedAt: null,
            expiresAt: { gt: now },
          },
          data: { refreshHash: tokenHash(refresh) },
        })
        if (replaced.count === 1) {
          await transaction.sessionRotation.create({
            data: {
              userId: current.userId,
              sessionId: current.id,
              refreshHash: digest,
            },
          })
          return current
        }
      }
      const used = await transaction.sessionRotation.findUnique({
        where: { refreshHash: digest },
      })
      if (used) {
        await transaction.session.updateMany({
          where: { id: used.sessionId, userId: used.userId, revokedAt: null },
          data: { revokedAt: now },
        })
      }
      return null
    })
    if (!session) throw invalidSession()
    return { refresh, auth: await this.sign(session.user, session.id) }
  }

  private async sign(user: PublicUser, sessionId: string): Promise<AuthResult> {
    const accessToken = await new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('sellerscope')
      .setAudience('sellerscope-web')
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(expiresIn(accessSeconds))
      .sign(this.secret)
    return { accessToken, expiresIn: accessSeconds, user }
  }

  async authenticate(header?: string) {
    if (!header?.startsWith('Bearer ') || header.length > 4096)
      throw invalidSession()
    let userId: string | undefined
    let sessionId: unknown
    try {
      const { payload } = await jwtVerify(header.slice(7), this.secret, {
        issuer: 'sellerscope',
        audience: 'sellerscope-web',
        algorithms: ['HS256'],
        requiredClaims: ['sub', 'sid', 'exp'],
      })
      userId = payload.sub
      sessionId = payload.sid
    } catch {
      throw invalidSession()
    }
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (
      !userId ||
      !uuid.test(userId) ||
      typeof sessionId !== 'string' ||
      !uuid.test(sessionId)
    )
      throw invalidSession()
    const session = await this.db.session.findFirst({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: { select: selectUser } },
    })
    if (!session) throw invalidSession()
    return { user: session.user, sessionId: session.id }
  }

  async sessions(userId: string, currentId: string) {
    const sessions = await this.db.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, deviceLabel: true, expiresAt: true, createdAt: true },
    })
    return sessions.map((session) => ({
      ...session,
      current: session.id === currentId,
    }))
  }

  async revoke(userId: string, sessionId?: string) {
    const { count } = await this.db.session.updateMany({
      where: { userId, id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    return count
  }

  async logout(token: string) {
    if (!validToken(token)) return
    const digest = tokenHash(token)
    await this.db.$transaction(async (transaction) => {
      const now = new Date()
      const current = await transaction.session.updateMany({
        where: { refreshHash: digest, revokedAt: null },
        data: { revokedAt: now },
      })
      if (current.count) return
      const previous = await transaction.sessionRotation.findUnique({
        where: { refreshHash: digest },
      })
      if (previous)
        await transaction.session.updateMany({
          where: {
            id: previous.sessionId,
            userId: previous.userId,
            revokedAt: null,
          },
          data: { revokedAt: now },
        })
    })
  }

  requireRole(role: Role, actual: Role) {
    if (role !== actual)
      throw problem(403, 'FORBIDDEN', 'Your account does not have access.')
  }

  isAuthFailure(error: unknown) {
    return error instanceof HttpException && error.getStatus() === 401
  }
}
