import { randomUUID } from 'node:crypto'
import { json, raw } from 'express'
import type { Request, Response, NextFunction } from 'express'
import { Logger, type INestApplication } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { pinoHttp } from 'pino-http'
import { ErrorFilter } from './http.js'

export function configure(app: INestApplication) {
  app.setGlobalPrefix('api/v1')
  app.use(
    pinoHttp({
      genReqId: (_request, response) => {
        const id = randomUUID()
        response.setHeader('X-Request-Id', id)
        return id
      },
      serializers: {
        req: (request) => ({
          id: request.id,
          method: request.method,
          path: request.url.split('?')[0],
        }),
        res: (response) => ({ status: response.statusCode }),
        err: (error) => ({ type: error.type }),
      },
      quietReqLogger: true,
      autoLogging: {
        ignore: (request) =>
          request.url?.startsWith('/api/v1/health/') ?? false,
      },
      level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
    }),
  )
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Robots-Tag', 'noindex, nofollow')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()',
    )
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'no-referrer')
    next()
  })
  app.use(
    '/api/v1/billing/webhook',
    raw({ type: 'application/json', limit: '64kb', inflate: false }),
  )
  app.use(json({ limit: '16kb' }))
  app.useGlobalFilters(new ErrorFilter())
  const options = new DocumentBuilder()
    .setTitle('Kazlytics API')
    .setVersion('1')
    .addBearerAuth()
    .build()
  SwaggerModule.setup(
    'api/v1/openapi',
    app,
    SwaggerModule.createDocument(app, options),
    { jsonDocumentUrl: 'api/v1/openapi.json' },
  )
  app.enableShutdownHooks()
  app.useLogger(new Logger('SellerScope'))
}
