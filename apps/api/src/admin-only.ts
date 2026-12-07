import { Injectable } from '@nestjs/common'
import type { CanActivate, ExecutionContext } from '@nestjs/common'
import { AuthService } from './auth.service.js'
import type { AuthenticatedRequest } from './signed-in.js'

@Injectable()
export class AdminOnly implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(context: ExecutionContext) {
    this.auth.requireRole(
      'ADMIN',
      context.switchToHttp().getRequest<AuthenticatedRequest>().principal.user
        .role,
    )
    return true
  }
}
