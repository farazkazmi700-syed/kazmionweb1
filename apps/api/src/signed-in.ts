import { Injectable } from '@nestjs/common'
import type { CanActivate, ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'
import { AuthService } from './auth.service.js'

type Principal = Awaited<ReturnType<AuthService['authenticate']>>
export type AuthenticatedRequest = Request & { principal: Principal }
@Injectable()
export class SignedIn implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    request.principal = await this.auth.authenticate(
      request.get('authorization'),
    )
    return true
  }
}
