import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { IMAGE_COOKIE, IMAGE_COOKIE_PATH } from '../questions/image-credentials.interceptor';
import { normalizePem, TOKEN_AUDIENCE, TOKEN_ISSUER, type AccessClaims } from '../identity/identity-token';
import { resolveIdentityUser, type IdentityUser } from '../identity/identity-account';

/** Accepts account-center access tokens (RS256) and maps them to the local Teacher or Student through identityId. */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService, private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([ExtractJwt.fromAuthHeaderAsBearerToken(), request => {
        if (!String(request.originalUrl ?? request.url).startsWith(IMAGE_COOKIE_PATH + '/')) return null;
        return String(request.headers.cookie ?? '').split(';').map(value => value.trim()).find(value => value.startsWith(IMAGE_COOKIE + '='))?.slice(IMAGE_COOKIE.length + 1) ?? null;
      }]),
      ignoreExpiration: false,
      secretOrKey: normalizePem(configService.getOrThrow<string>('ACCOUNTS_JWT_PUBLIC_KEY')),
      algorithms: ['RS256'],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
  }

  validate(claims: AccessClaims): Promise<IdentityUser> {
    return resolveIdentityUser(this.prisma, claims);
  }
}
