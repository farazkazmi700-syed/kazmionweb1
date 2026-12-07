import { randomUUID } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import { PrismaClient } from '@prisma/client'
import { Redis } from 'ioredis'
import nodemailer from 'nodemailer'
import { CONFIG } from './config.js'
import type { Config } from './config.js'

@Injectable()
export class Database extends PrismaClient {
  constructor(@Inject(CONFIG) config: Config) {
    super({ datasourceUrl: config.DATABASE_URL })
  }
  async onModuleInit() {
    await this.$connect()
  }
  async onModuleDestroy() {
    await this.$disconnect()
  }
}

const incrementWithExpiry = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count
`
const getAndDeleteIfMatch = `
local value = redis.call('GET', KEYS[1])
if not value then return end
local state = cjson.decode(value)
if state.binding ~= ARGV[1] then return end
redis.call('DEL', KEYS[1])
return value
`

@Injectable()
export class Cache extends Redis {
  constructor(@Inject(CONFIG) config: Config) {
    super(config.REDIS_URL, {
      lazyConnect: true,
      keyPrefix:
        config.NODE_ENV === 'test' ? 'test:' + randomUUID() + ':' : undefined,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (attempt) => Math.min(attempt * 250, 3000),
    })
    this.on('error', () => console.warn('Redis connection unavailable'))
  }
  async onModuleInit() {
    await this.connect()
  }
  onModuleDestroy() {
    this.disconnect()
  }
  async count(key: string, seconds: number) {
    return Number(await this.eval(incrementWithExpiry, 1, key, seconds))
  }
  async takeOAuth(key: string, binding: string) {
    return (await this.eval(getAndDeleteIfMatch, 1, key, binding)) as
      string | null
  }
}

@Injectable()
export class Mailer {
  private readonly transport
  constructor(@Inject(CONFIG) private readonly config: Config) {
    this.transport = nodemailer.createTransport(config.SMTP_URL)
  }
  async send(
    email: string,
    kind: 'verify-email' | 'reset-password',
    token: string,
  ) {
    const subject =
      kind === 'verify-email'
        ? 'Verify your Kazlytics email'
        : 'Reset your Kazlytics password'
    const url = new URL('/' + kind, this.config.PUBLIC_ORIGIN)
    url.hash = new URLSearchParams({ token }).toString()
    await this.transport.sendMail({
      from: this.config.MAIL_FROM,
      to: email,
      subject,
      text:
        subject +
        ' using this link:\n\n' +
        url.href +
        '\n\nIf you didn’t request this, you can ignore this message.',
    })
  }
  async sendSupport(
    to: string,
    replyTo: string,
    topic: 'support' | 'feedback' | 'privacy',
    text: string,
  ) {
    await this.transport.sendMail({
      from: this.config.MAIL_FROM,
      to,
      replyTo,
      subject: 'Kazlytics ' + topic + ' request',
      text,
    })
  }

  async sendWatchDigest(email: string, lines: string[]) {
    const url = new URL('/app/watch', this.config.PUBLIC_ORIGIN)
    await this.transport.sendMail({
      from: this.config.MAIL_FROM,
      to: email,
      subject: 'Kazlytics competitor watch digest',
      text: [
        'Changes from your watched items',
        ...lines,
        '',
        'Open Competitor Watch to manage email preferences:',
        url.href,
      ].join('\n'),
    })
  }
}
