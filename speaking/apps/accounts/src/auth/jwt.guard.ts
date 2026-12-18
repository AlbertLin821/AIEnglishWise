import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import type { Actor } from '../access/rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AUTH_CONFIG, type AuthConfig } from './auth.service.js';
import { verifyAccessToken } from './tokens.js';

export interface ActorRequest {
  headers: Record<string, string | string[] | undefined>;
  actor?: Actor;
}

/**
 * Verifies the bearer access token, then re-checks authVersion and disabledAt in the
 * database so a signature-valid token from before a password change or disable is refused.
 * Sets `request.actor` for `@CurrentActor()`.
 */
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(
    private readonly db: PrismaService,
    @Inject(AUTH_CONFIG) private readonly cfg: AuthConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ActorRequest>();
    const header = request.headers.authorization;
    const match = typeof header === 'string' ? /^Bearer ([^\s]+)$/i.exec(header) : null;
    if (!match) throw new UnauthorizedException();
    let claims;
    try {
      claims = await verifyAccessToken(match[1]!, { publicKey: this.cfg.publicKey });
    } catch {
      throw new UnauthorizedException();
    }
    const identity = await this.db.identity.findUnique({
      where: { id: claims.sub },
      select: { id: true, role: true, authVersion: true, disabledAt: true },
    });
    if (!identity || identity.disabledAt || identity.authVersion !== claims.av) throw new UnauthorizedException();
    request.actor = { id: identity.id, role: identity.role };
    return true;
  }
}

/** Use after JwtGuard: `@UseGuards(JwtGuard, AdminGuard)`. */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<ActorRequest>();
    if (request.actor?.role !== 'ADMIN') throw new ForbiddenException();
    return true;
  }
}
