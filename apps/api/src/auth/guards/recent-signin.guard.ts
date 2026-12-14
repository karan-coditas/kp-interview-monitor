import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';

const RECENT_SIGNIN_WINDOW_MS = 15 * 60_000; // 15 minutes

@Injectable()
export class RecentSignInGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { user?: { iat?: number } }>();
    const iat = req.user?.iat;
    if (!iat) throw new ForbiddenException('auth.reauth_required');
    const issuedAt = iat * 1000;
    if (Date.now() - issuedAt > RECENT_SIGNIN_WINDOW_MS) {
      throw new ForbiddenException('auth.reauth_required');
    }
    return true;
  }
}
