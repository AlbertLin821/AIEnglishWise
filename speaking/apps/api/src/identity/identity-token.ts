import { JwtService } from '@nestjs/jwt';

export type Platform = 'speaking' | 'writing';

export const TOKEN_ISSUER = 'aienglishwise-accounts';
export const TOKEN_AUDIENCE = 'aienglishwise';

/** Duplicated verbatim from the account center (speaking/apps/accounts/src/auth/tokens.ts). */
export type AccessClaims = {
  sub: string;
  role: 'ADMIN' | 'TEACHER' | 'STUDENT';
  av: number;
  platforms: Platform[];
  name: string;
};

/** PEM keys arrive on one env line with "\n" escaped. */
export function normalizePem(pem: string): string {
  return pem.includes('\\n') ? pem.replace(/\\n/g, '\n') : pem;
}

const jwt = new JwtService();

/** Verifies an account-center access token: RS256 only, issuer and audience pinned. */
export function verifyIdentityToken(token: string, publicKey: string): AccessClaims {
  return jwt.verify<AccessClaims>(token, {
    algorithms: ['RS256'],
    publicKey: normalizePem(publicKey),
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  });
}
