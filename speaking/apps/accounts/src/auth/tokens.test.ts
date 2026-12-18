import { generateKeyPairSync } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { type AccessClaims, signAccessToken, verifyAccessToken } from './tokens.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const other = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const identity = { id: '11111111-1111-4111-8111-111111111111', role: 'TEACHER' as const, authVersion: 3, name: 'Ms Lin' };

describe('access tokens', () => {
  it('access token verifies with the public key and carries platforms', async () => {
    const token = await signAccessToken(identity, ['speaking', 'writing'], { privateKey });
    const claims: AccessClaims = await verifyAccessToken(token, { publicKey });
    expect(claims).toMatchObject({
      sub: identity.id,
      role: 'TEACHER',
      av: 3,
      platforms: ['speaking', 'writing'],
      name: 'Ms Lin',
    });
    const payload = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString());
    expect(payload.iss).toBe('aienglishwise-accounts');
    expect(payload.aud).toBe('aienglishwise');
    expect(payload.exp - payload.iat).toBe(15 * 60);
    expect(JSON.parse(Buffer.from(token.split('.')[0]!, 'base64url').toString()).alg).toBe('RS256');
  });

  it('rejects a token signed with another key', async () => {
    const token = await signAccessToken(identity, [], { privateKey: other.privateKey });
    await expect(verifyAccessToken(token, { publicKey })).rejects.toThrow();
  });

  it('accepts keys whose newlines are escaped as \\n', async () => {
    const escaped = (pem: string) => pem.replace(/\n/g, '\\n');
    const token = await signAccessToken(identity, ['writing'], { privateKey: escaped(privateKey) });
    const claims = await verifyAccessToken(token, { publicKey: escaped(publicKey) });
    expect(claims.platforms).toEqual(['writing']);
  });
});
