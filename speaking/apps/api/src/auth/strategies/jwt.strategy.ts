import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import type { AuthUser } from '@speakingwise/shared';

import { PrismaService } from '../../prisma/prisma.service.js';
import { normalizePem, TOKEN_AUDIENCE, TOKEN_ISSUER, type AccessClaims } from '../../identity/identity-token.js';
import { toAuthUser } from '../auth.service.js';

export type IdentityAuthUser = AuthUser & { readOnly: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Accepts account-center access tokens (RS256) and maps them to the local user through identityId. */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: normalizePem(config.getOrThrow<string>('ACCOUNTS_JWT_PUBLIC_KEY')),
      algorithms: ['RS256'],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
  }

  async validate(claims: AccessClaims): Promise<IdentityAuthUser> {
    if (typeof claims.sub !== 'string' || !UUID.test(claims.sub) || !Number.isInteger(claims.av) || claims.av < 0) {
      throw new UnauthorizedException('Invalid session');
    }
    const user = await this.prisma.user.findUnique({ where: { identityId: claims.sub } });

    if (!user || user.deletedAt || claims.av !== user.identityAuthVersion || (!user.platformEnabled && !user.platformReadOnly)) {
      throw new UnauthorizedException('Session expired');
    }

    return { ...toAuthUser(user), readOnly: user.platformReadOnly && !user.platformEnabled };
  }
}
