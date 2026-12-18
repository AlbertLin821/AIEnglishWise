import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from '../src/identity/identity-token';
import type { PrismaService } from '../src/prisma/prisma.service';

/**
 * Login moved to the account center. E2E specs sign their own account-center tokens with a throwaway key:
 * call installIdentityKey() before compiling the Nest module, then identityToken() per account.
 */
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const jwt = new JwtService();

export function installIdentityKey(): void {
  process.env.ACCOUNTS_JWT_PUBLIC_KEY = keys.publicKey.replace(/\n/g, '\\n');
}

/** Links the row to a fresh identity and returns a valid access token for it. */
export async function identityToken(db: PrismaService, account: { kind: 'teacher' | 'student'; id: number; role?: string }, options: { expiresIn?: number } = {}): Promise<string> {
  const identityId = randomUUID();
  const row = account.kind === 'student'
    ? await db.student.update({ where: { id: account.id }, data: { identityId }, select: { identityAuthVersion: true } })
    : await db.teacher.update({ where: { id: account.id }, data: { identityId }, select: { identityAuthVersion: true, role: true } });
  const role = account.kind === 'student' ? 'STUDENT' : (account.role ?? (row as { role?: string }).role) === 'admin' ? 'ADMIN' : 'TEACHER';
  return jwt.sign({ sub: identityId, role, av: row.identityAuthVersion, platforms: ['writing'], name: 'E2E' }, {
    algorithm: 'RS256', privateKey: keys.privateKey, expiresIn: options.expiresIn ?? 300, issuer: TOKEN_ISSUER, audience: TOKEN_AUDIENCE,
  });
}
