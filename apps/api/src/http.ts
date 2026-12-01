import { Catch, HttpException } from '@nestjs/common'
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common'
import type { Request, Response } from 'express'
import type { ZodType } from 'zod'

export const problem = (
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
) => new HttpException({ code, message, fields }, status)

export function input<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const fields = Object.fromEntries(
    result.error.issues.map((issue) => [
      issue.path.join('.') || 'request',
      issue.message,
    ]),
  )
  throw problem(422, 'INVALID_FIELDS', 'Check the highlighted fields.', fields)
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp()
    const request = http.getRequest<Request>()
    const response = http.getResponse<Response>()
    if (response.headersSent) return
    const bodyParserStatus =
      error instanceof Error &&
      'status' in error &&
      typeof error.status === 'number' &&
      error.status >= 400 &&
      error.status < 500
        ? error.status
        : undefined
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : (bodyParserStatus ?? 500)
    if (
      status === 429 &&
      error instanceof HttpException &&
      'retryAfter' in error &&
      typeof error.retryAfter === 'number'
    ) {
      response.setHeader('Retry-After', error.retryAfter)
    }
    const body =
      error instanceof HttpException ? error.getResponse() : undefined
    const detail =
      typeof body === 'object' && body !== null && 'code' in body
        ? body
        : {
            code: status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED',
            message:
              status === 500
                ? 'Something went wrong.'
                : 'The request could not be completed.',
          }
    if (status >= 500)
      request.log?.error(
        { errorName: error instanceof Error ? error.name : 'Unknown' },
        'Request failed',
      )
    response
      .status(status)
      .json({ error: { ...detail, requestId: request.id } })
  }
}
