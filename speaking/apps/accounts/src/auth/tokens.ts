import { JwtService } from '@nestjs/jwt';

import type { Platform, Role } from '../access/rules.js';
import { loadKeys, normalizePem } from './keys.js';

export type { Platform };

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const TOKEN_ISSUER = 'aienglishwise-accounts';
export const TOKEN_AUDIENCE = 'aienglishwise';

/** Duplicated verbatim in each platform's identity-token.ts. */
export type AccessClaims = {
  sub: string;
  role: 'ADMIN' | 'TEACHER' | 'STUDENT';
  av: number;
  platforms: Platform[];
  name: string;
};

const jwt = new JwtService();

export async function signAccessToken(
  identity: { id: string; role: Role; authVersion: number; name: string },
  platforms: Platform[],
  keys: { privateKey?: string } = {},
): Promise<string> {
  const claims: AccessClaims = { sub: identity.id, role: identity.role, av: identity.authVersion, platforms, name: identity.name };
  return jwt.signAsync(claims, {
    algorithm: 'RS256',
    privateKey: normalizePem(keys.privateKey ?? loadKeys().privateKey),
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  });
}

export async function verifyAccessToken(token: string, keys: { publicKey?: string } = {}): Promise<AccessClaims> {
  return jwt.verifyAsync<AccessClaims>(token, {
    algorithms: ['RS256'],
    publicKey: normalizePem(keys.publicKey ?? loadKeys().publicKey),
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  });
}
