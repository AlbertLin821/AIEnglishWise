import 'reflect-metadata';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { Controller, Get, Post, UseGuards, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { JwtStrategy } from '../auth/strategies/jwt.strategy.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { TOKEN_AUDIENCE, TOKEN_ISSUER, verifyIdentityToken, type AccessClaims } from './identity-token.js';

const pair = () => generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const trusted = pair();
const stranger = pair();
const jwt = new JwtService();

function sign(claims: Partial<AccessClaims> & { sub: string }, privateKey = trusted.privateKey, options: { issuer?: string; audience?: string } = {}) {
  const body: AccessClaims = { role: 'STUDENT', av: 0, platforms: ['speaking'], name: 'Probe', ...claims };
  return jwt.sign(body, { algorithm: 'RS256', privateKey, expiresIn: 300, issuer: options.issuer ?? TOKEN_ISSUER, audience: options.audience ?? TOKEN_AUDIENCE });
}

type Row = { id: string; identityId: string; email: string; name: string; role: 'STUDENT' | 'TEACHER' | 'ADMIN'; passwordHash: string; authVersion: number; identityAuthVersion: number; platformEnabled: boolean; platformReadOnly: boolean; deletedAt: Date | null; locale: string; level: string | null };
const rows = new Map<string, Row>();
const fakePrisma = { user: { findUnique: async ({ where }: { where: { identityId: string } }) => rows.get(where.identityId) ?? null } };
function user(patch: Partial<Row> = {}): Row {
  const identityId = randomUUID();
  const row: Row = { id: randomUUID(), identityId, email: 'probe@example.invalid', name: 'Probe', role: 'STUDENT', passwordHash: '!', authVersion: 0, identityAuthVersion: 0, platformEnabled: true, platformReadOnly: false, deletedAt: null, locale: 'ZH_TW', level: null, ...patch };
  rows.set(row.identityId, row);
  return row;
}

@UseGuards(JwtAuthGuard)
@Controller('probe')
class ProbeController {
  @Get() read() { return { ok: true }; }
  @Post() write() { return { ok: true }; }
}

describe('identity tokens', () => {
  it('verifies an RS256 token from the account center', () => {
    const claims = verifyIdentityToken(sign({ sub: 'abc', av: 4 }), trusted.publicKey);
    expect(claims).toMatchObject({ sub: 'abc', av: 4, role: 'STUDENT' });
  });

  it('rejects a token signed with another key, a wrong audience or issuer, and HS256', () => {
    expect(() => verifyIdentityToken(sign({ sub: 'abc' }, stranger.privateKey), trusted.publicKey)).toThrow();
    expect(() => verifyIdentityToken(sign({ sub: 'abc' }, trusted.privateKey, { audience: 'other' }), trusted.publicKey)).toThrow();
    expect(() => verifyIdentityToken(sign({ sub: 'abc' }, trusted.privateKey, { issuer: 'other' }), trusted.publicKey)).toThrow();
    const hs = jwt.sign({ sub: 'abc', role: 'STUDENT', av: 0, platforms: [], name: 'x' }, { secret: trusted.publicKey, algorithm: 'HS256', issuer: TOKEN_ISSUER, audience: TOKEN_AUDIENCE });
    expect(() => verifyIdentityToken(hs, trusted.publicKey)).toThrow();
  });

  it('accepts a public key with escaped newlines', () => {
    const escaped = trusted.publicKey.replace(/\n/g, '\\n');
    expect(verifyIdentityToken(sign({ sub: 'abc' }), escaped).sub).toBe('abc');
  });
});

describe('speaking requests with identity tokens', () => {
  let app: INestApplication;
  beforeAll(async () => {
    new JwtStrategy({ getOrThrow: () => trusted.publicKey.replace(/\n/g, '\\n') } as never, fakePrisma as never);
    const module = await Test.createTestingModule({ controllers: [ProbeController] }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app?.close());

  const call = (method: 'get' | 'post', token: string) => request(app.getHttpServer())[method]('/probe').set('Authorization', `Bearer ${token}`);

  it('returns 200 for a current identity token', async () => {
    const row = user({ identityAuthVersion: 2 });
    await call('get', sign({ sub: row.identityId, av: 2 })).expect(200);
  });

  it('returns 401 for a token signed with another key', async () => {
    const row = user();
    await call('get', sign({ sub: row.identityId }, stranger.privateKey)).expect(401);
  });

  it('returns 401 when the token auth version is stale (Review Focus 2)', async () => {
    const row = user({ identityAuthVersion: 3 });
    await call('get', sign({ sub: row.identityId, av: 2 })).expect(401);
  });

  it('returns 401 for an unknown identity, a deleted user, or a platform-disabled user', async () => {
    await call('get', sign({ sub: randomUUID() })).expect(401);
    await call('get', sign({ sub: user({ deletedAt: new Date() }).identityId })).expect(401);
    await call('get', sign({ sub: user({ platformEnabled: false, platformReadOnly: false }).identityId })).expect(401);
  });

  it('lets a read-only user GET but not POST', async () => {
    const row = user({ platformEnabled: false, platformReadOnly: true });
    await call('get', sign({ sub: row.identityId })).expect(200);
    await call('post', sign({ sub: row.identityId })).expect(403);
  });

  it('lets an enabled user POST', async () => {
    const row = user();
    await call('post', sign({ sub: row.identityId })).expect(201);
  });
});
