import 'reflect-metadata';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { Controller, Get, Post, UseGuards, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { JwtStrategy } from '../auth/jwt.strategy';
import { JwtAuthGuard } from '../auth/guards';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { TOKEN_AUDIENCE, TOKEN_ISSUER, verifyIdentityToken, type AccessClaims } from './identity-token';
import { SessionClassOpenGuard } from './class-platform';
import { CheatGateway } from '../cheat/cheat.gateway';

const pair = () => generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const trusted = pair();
const stranger = pair();
const jwt = new JwtService();

function sign(claims: Partial<AccessClaims> & { sub: string }, privateKey = trusted.privateKey, options: { issuer?: string; audience?: string } = {}) {
  const body: AccessClaims = { role: 'STUDENT', av: 0, platforms: ['writing'], name: 'Probe', ...claims };
  return jwt.sign(body, { algorithm: 'RS256', privateKey, expiresIn: 300, issuer: options.issuer ?? TOKEN_ISSUER, audience: options.audience ?? TOKEN_AUDIENCE });
}

type Account = { id: number; identityId: string; identityAuthVersion: number; platformEnabled: boolean; platformReadOnly: boolean };
type TeacherRow = Account & { email: string; name: string; role: string };
type StudentRow = Account & { studentId: string; name: string; schoolName: string; deletedAt: Date | null; classes: { class: { id: number; name: string } }[] };

let nextId = 1;
const teachers = new Map<string, TeacherRow>();
const students = new Map<string, StudentRow>();
const sessions = new Map<number, { classId: number | null }>();
const classes = new Map<number, { platformEnabled: boolean }>();
const byIdOrIdentity = <T extends Account>(rows: Map<string, T>, where: { identityId?: string; id?: number }) =>
  [...rows.values()].find((row) => (where.identityId !== undefined ? row.identityId === where.identityId : row.id === where.id)) ?? null;
const fakePrisma = {
  teacher: { findUnique: async ({ where }: { where: { identityId?: string; id?: number } }) => byIdOrIdentity(teachers, where) },
  student: { findUnique: async ({ where }: { where: { identityId?: string; id?: number } }) => byIdOrIdentity(students, where) },
  examSession: { findUnique: async ({ where }: { where: { id: number } }) => sessions.get(where.id) ?? null },
  class: { findUnique: async ({ where }: { where: { id: number } }) => classes.get(where.id) ?? null },
};

function teacher(patch: Partial<TeacherRow> = {}): TeacherRow {
  const row: TeacherRow = { id: nextId++, identityId: randomUUID(), identityAuthVersion: 0, platformEnabled: true, platformReadOnly: false, email: 'probe@example.invalid', name: 'Probe Teacher', role: 'teacher', ...patch };
  teachers.set(row.identityId, row);
  return row;
}
function student(patch: Partial<StudentRow> = {}): StudentRow {
  const row: StudentRow = { id: nextId++, identityId: randomUUID(), identityAuthVersion: 0, platformEnabled: true, platformReadOnly: false, studentId: 'KS-1301', name: 'Probe Student', schoolName: 'KS', deletedAt: null, classes: [], ...patch };
  students.set(row.identityId, row);
  return row;
}

@UseGuards(JwtAuthGuard)
@Controller('probe')
class ProbeController {
  @Get() read() { return { ok: true }; }
  @Post() write() { return { ok: true }; }
  @Post('sessions/:sessionId') @UseGuards(SessionClassOpenGuard) start() { return { ok: true }; }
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

describe('writing requests with identity tokens', () => {
  let app: INestApplication;
  beforeAll(async () => {
    new JwtStrategy({ getOrThrow: () => trusted.publicKey.replace(/\n/g, '\\n'), get: () => undefined } as never, fakePrisma as never);
    const module = await Test.createTestingModule({
      controllers: [ProbeController, AuthController],
      providers: [AuthService, SessionClassOpenGuard, { provide: PrismaService, useValue: fakePrisma }],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app?.close());

  const call = (method: 'get' | 'post', token: string, path = '/probe') => request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${token}`);

  it('returns 200 for a current student and a current teacher token', async () => {
    const learner = student({ identityAuthVersion: 2 });
    await call('get', sign({ sub: learner.identityId, av: 2 })).expect(200);
    const staff = teacher();
    await call('get', sign({ sub: staff.identityId, role: 'TEACHER' })).expect(200);
  });

  it('returns 401 for a token signed with another key', async () => {
    const row = student();
    await call('get', sign({ sub: row.identityId }, stranger.privateKey)).expect(401);
  });

  it('returns 401 when the token auth version is stale (Review Focus 2)', async () => {
    const learner = student({ identityAuthVersion: 3 });
    await call('get', sign({ sub: learner.identityId, av: 2 })).expect(401);
    const staff = teacher({ identityAuthVersion: 5 });
    await call('get', sign({ sub: staff.identityId, role: 'ADMIN', av: 4 })).expect(401);
  });

  it('returns 401 for an unknown identity, a deleted student, a platform-disabled account, or a role-mismatched token', async () => {
    await call('get', sign({ sub: randomUUID() })).expect(401);
    await call('get', sign({ sub: student({ deletedAt: new Date() }).identityId })).expect(401);
    await call('get', sign({ sub: student({ platformEnabled: false, platformReadOnly: false }).identityId })).expect(401);
    await call('get', sign({ sub: teacher({ platformEnabled: false }).identityId, role: 'TEACHER' })).expect(401);
    await call('get', sign({ sub: teacher().identityId, role: 'STUDENT' })).expect(401);
  });

  it('lets a read-only user GET but not POST', async () => {
    const row = student({ platformEnabled: false, platformReadOnly: true });
    await call('get', sign({ sub: row.identityId })).expect(200);
    const denied = await call('post', sign({ sub: row.identityId })).expect(403);
    expect(denied.body.code).toBe('PLATFORM_READ_ONLY');
  });

  it('lets an enabled user POST', async () => {
    await call('post', sign({ sub: student().identityId })).expect(201);
  });

  it('session returns the student profile for a STUDENT token', async () => {
    const row = student({ studentId: 'KS-1302', name: '王小明', schoolName: 'KS 高中', classes: [{ class: { id: 7, name: '一年一班' } }, { class: { id: 9, name: '英語加強' } }] });
    const response = await call('get', sign({ sub: row.identityId }), '/api/auth/session').expect(200);
    expect(response.body).toEqual({
      role: 'student',
      readOnly: false,
      student: { id: row.id, studentId: 'KS-1302', name: '王小明', schoolName: 'KS 高中', classIds: [7, 9], classNames: ['一年一班', '英語加強'], className: '一年一班、英語加強' },
    });
  });

  it('session returns the teacher profile for a TEACHER or ADMIN token', async () => {
    const row = teacher({ email: 'lead@school.example', name: 'Lead', role: 'admin' });
    const response = await call('get', sign({ sub: row.identityId, role: 'ADMIN' }), '/api/auth/session').expect(200);
    expect(response.body).toEqual({ role: 'admin', readOnly: false, teacher: { id: row.id, email: 'lead@school.example', name: 'Lead', role: 'admin' } });
  });

  it('refuses to start activity in a class whose platform is closed, with CLASS_PLATFORM_CLOSED', async () => {
    const token = sign({ sub: student().identityId });
    classes.set(501, { platformEnabled: false });
    classes.set(502, { platformEnabled: true });
    sessions.set(601, { classId: 501 });
    sessions.set(602, { classId: 502 });
    const denied = await call('post', token, '/probe/sessions/601').expect(403);
    expect(denied.body.code).toBe('CLASS_PLATFORM_CLOSED');
    await call('post', token, '/probe/sessions/602').expect(201);
  });
});

describe('cheat socket with a read-only identity', () => {
  it('refuses cheat:report writes from a read-only socket and accepts them from a writable one', async () => {
    const logCheatEventForStudent = jest.fn().mockResolvedValue({ action: 'warn', created: false, warningNumber: 1, remainingWarnings: 2, log: { id: 1, createdAt: new Date() } });
    const gateway = new CheatGateway({ logCheatEventForStudent } as never, {} as never, {} as never);
    const socket = (readOnly: boolean) => ({ data: { user: { id: 5, role: 'student', type: 'student', readOnly } }, emit: jest.fn() }) as never;

    await expect(gateway.handleCheatReport({ sessionId: 1, eventType: 'blur' }, socket(true))).resolves.toEqual({ status: 'forbidden', code: 'PLATFORM_READ_ONLY' });
    expect(logCheatEventForStudent).not.toHaveBeenCalled();

    await gateway.handleCheatReport({ sessionId: 1, eventType: 'blur' }, socket(false));
    expect(logCheatEventForStudent).toHaveBeenCalledWith(1, 5, 'blur', undefined);
  });
});
