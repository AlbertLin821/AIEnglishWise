import { generateKeyPairSync } from 'node:crypto';

import bcrypt from 'bcryptjs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService, type MailSender } from './auth.service.js';
import { verifyAccessToken } from './tokens.js';

// Needs a disposable local database (name ends in _synctest) with the accounts schema applied.
const url = process.env.ACCOUNTS_TEST_DATABASE_URL;

const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

class FakeMailer implements MailSender {
  sent: { email: string; code: string }[] = [];
  async sendResetCode(email: string, code: string) {
    this.sent.push({ email, code });
  }
}

describe.skipIf(!url)('auth service', () => {
  if (!url) return;
  const target = new URL(url);
  if (!['localhost', '127.0.0.1', 'postgres'].includes(target.hostname) || !target.pathname.endsWith('_synctest')) {
    throw new Error('Use a disposable local *_synctest database');
  }
  const db = new PrismaService({ datasourceUrl: url });
  const mailer = new FakeMailer();
  let auth: AuthService;
  afterAll(() => db.$disconnect());

  beforeEach(async () => {
    mailer.sent = [];
    auth = new AuthService(db, mailer, { privateKey: keys.privateKey, publicKey: keys.publicKey, codeSecret: 'test-secret' });
    await db.passwordResetCode.deleteMany();
    await db.refreshToken.deleteMany();
    await db.syncJob.deleteMany();
    await db.accountAlias.deleteMany();
    await db.platformLink.deleteMany();
    await db.rosterClassStudent.deleteMany();
    await db.rosterClassTeacher.deleteMany();
    await db.rosterClass.deleteMany();
    await db.schoolTeacher.deleteMany();
    await db.identity.deleteMany();
    await db.school.deleteMany();
  });

  const hash = (pw: string) => bcrypt.hash(pw, 4);
  const n = () => Math.random().toString(36).slice(2, 10);

  async function staff(extra: Record<string, unknown> = {}) {
    return db.identity.create({
      data: {
        role: 'TEACHER',
        account: `teacher-${n()}@example.com`,
        name: 'Teacher',
        passwordHash: await hash('old-password'),
        speakingEnabled: true,
        writingEnabled: false,
        ...extra,
      },
    });
  }

  async function student(account = 'KS-1301') {
    const school = await db.school.create({ data: { name: `S-${n()}`, code: 'KS', speakingDefault: true, writingDefault: true } });
    return db.identity.create({
      data: { role: 'STUDENT', account, name: 'Stu', passwordHash: await hash('student1'), schoolId: school.id },
    });
  }

  it('forgot returns 202 for unknown and student accounts without sending mail', async () => {
    const s = await student('KS-1400');
    await expect(auth.forgot('nobody@example.com')).resolves.toEqual({ accepted: true });
    await expect(auth.forgot(s.account)).resolves.toEqual({ accepted: true });
    expect(mailer.sent).toEqual([]);
    expect(await db.passwordResetCode.count()).toBe(0);
  });

  it('forgot swallows mail failures and never throws', async () => {
    const t = await staff();
    const broken = new AuthService(
      db,
      { sendResetCode: async () => { throw new Error('smtp down'); } },
      { privateKey: keys.privateKey, publicKey: keys.publicKey, codeSecret: 'test-secret' },
    );
    await expect(broken.forgot(t.account)).resolves.toEqual({ accepted: true });
    expect(await db.passwordResetCode.count()).toBe(0);
  });

  it('reset with a valid code changes the password and bumps authVersion', async () => {
    const t = await staff();
    await auth.forgot(t.account.toUpperCase());
    expect(mailer.sent).toHaveLength(1);
    const { code } = mailer.sent[0]!;
    expect(code).toMatch(/^\d{6}$/);

    const wrong = code === '111111' ? '222222' : '111111';
    await expect(auth.reset(t.account, wrong, 'new-password-1')).rejects.toThrow(/Invalid or expired/);
    await auth.reset(t.account, code, 'new-password-1');

    const after = await db.identity.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.authVersion).toBe(t.authVersion + 1);
    expect(await bcrypt.compare('new-password-1', after.passwordHash)).toBe(true);
    await expect(auth.reset(t.account, code, 'new-password-2')).rejects.toThrow(/Invalid or expired/);
    expect(await db.syncJob.count({ where: { kind: 'identity', refId: t.id } })).toBeGreaterThan(0);
  });

  it('reset locks the code after five wrong attempts', async () => {
    const t = await staff();
    await auth.forgot(t.account);
    const { code } = mailer.sent[0]!;
    const wrong = code === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) await expect(auth.reset(t.account, wrong, 'new-password-1')).rejects.toThrow();
    await expect(auth.reset(t.account, code, 'new-password-1')).rejects.toThrow(/Invalid or expired/);
  });

  it('login accepts staff email in any case', async () => {
    const t = await staff({ account: 'mixed@example.com' });
    const res = await auth.login('MiXed@Example.com', 'old-password');
    expect(res.identity).toMatchObject({ id: t.id, role: 'TEACHER', account: 'mixed@example.com', platforms: ['speaking'] });
    const claims = await verifyAccessToken(res.accessToken, { publicKey: keys.publicKey });
    expect(claims).toMatchObject({ sub: t.id, av: 0, platforms: ['speaking'] });
    expect(res.refreshToken.length).toBeGreaterThan(30);
  });

  it('login accepts a student alias after a school move', async () => {
    const s = await student('NEW-0001');
    await db.accountAlias.create({ data: { account: 'KS-1301', identityId: s.id } });
    const res = await auth.login('ks-1301', 'student1');
    expect(res.identity.id).toBe(s.id);
    expect(res.identity.account).toBe('NEW-0001');
  });

  it('login rejects a disabled identity with the generic message', async () => {
    const t = await staff({ disabledAt: new Date() });
    const wrongPw = await auth.login(t.account, 'bad').catch((e) => e);
    const disabled = await auth.login(t.account, 'old-password').catch((e) => e);
    expect(disabled.getStatus()).toBe(401);
    expect(disabled.message).toBe(wrongPw.message);
    const unknown = await auth.login('nobody@example.com', 'x').catch((e) => e);
    expect(unknown.message).toBe(wrongPw.message);
  });

  it('login returns 429 after ten failures within 15 minutes', async () => {
    const t = await staff();
    for (let i = 0; i < 10; i++) await expect(auth.login(t.account, 'bad')).rejects.toMatchObject({ status: 401 });
    await expect(auth.login(t.account, 'old-password')).rejects.toMatchObject({ status: 429 });
  });

  it('refresh rotates the cookie token and rejects reuse of the old one', async () => {
    const t = await staff();
    const first = await auth.login(t.account, 'old-password');
    const second = await auth.refresh(first.refreshToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(second.identity.id).toBe(t.id);
    await expect(auth.refresh(first.refreshToken)).rejects.toMatchObject({ status: 401 });
    await expect(auth.refresh(second.refreshToken)).resolves.toBeTruthy();
    const stored = await db.refreshToken.findMany({ where: { identityId: t.id } });
    expect(stored.every((r) => r.tokenHash !== first.refreshToken)).toBe(true);
  });

  it('logout revokes the refresh token', async () => {
    const t = await staff();
    const first = await auth.login(t.account, 'old-password');
    await auth.logout(first.refreshToken);
    await expect(auth.refresh(first.refreshToken)).rejects.toMatchObject({ status: 401 });
  });

  it('change-password bumps authVersion and revokes refresh tokens', async () => {
    const t = await staff();
    const session = await auth.login(t.account, 'old-password');
    await expect(auth.changePassword(t.id, 'wrong-password', 'new-password-1')).rejects.toMatchObject({ status: 403 });
    await auth.changePassword(t.id, 'old-password', 'new-password-1');
    const after = await db.identity.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.authVersion).toBe(t.authVersion + 1);
    expect(await bcrypt.compare('new-password-1', after.passwordHash)).toBe(true);
    await expect(auth.refresh(session.refreshToken)).rejects.toMatchObject({ status: 401 });
    expect(await db.refreshToken.count({ where: { identityId: t.id, revokedAt: null } })).toBe(0);
    expect(await db.syncJob.count({ where: { kind: 'identity', refId: t.id } })).toBeGreaterThan(0);
  });

  it('me and the login identity carry read-only history platforms; the token claims do not', async () => {
    const s = await student();
    const t = await staff({ writingEnabled: true });
    const cls = await db.rosterClass.create({
      data: { schoolId: s.schoolId!, name: 'C', createdBy: t.id, writingOverride: false, students: { create: { studentId: s.id } } },
    });
    // writing was open before, so the student has a writing link
    await db.platformLink.create({ data: { identityId: s.id, platform: 'writing', localId: '7' } });
    const me = await auth.me(s.id);
    expect(me).toMatchObject({ platforms: ['speaking'], historyPlatforms: ['writing'] });
    const res = await auth.login(s.account, 'student1');
    expect(res.identity).toMatchObject({ platforms: ['speaking'], historyPlatforms: ['writing'] });
    const claims = await verifyAccessToken(res.accessToken, { publicKey: keys.publicKey });
    expect(claims.platforms).toEqual(['speaking']);
    expect(claims).not.toHaveProperty('historyPlatforms');
    const refreshed = await auth.refresh(res.refreshToken);
    expect(refreshed.identity).toMatchObject({ historyPlatforms: ['writing'] });
    expect(cls.id).toBeTruthy();
    const staffMe = await auth.me(t.id);
    expect(staffMe.historyPlatforms).toEqual([]);
  });

  it('me lists the schools of a teacher', async () => {
    const t = await staff();
    const school = await db.school.create({ data: { name: `S-${n()}`, code: 'AB', speakingDefault: true, writingDefault: false } });
    await db.schoolTeacher.create({ data: { schoolId: school.id, teacherId: t.id } });
    const me = await auth.me(t.id);
    expect(me).toMatchObject({ id: t.id, role: 'TEACHER', platforms: ['speaking'], schools: [{ id: school.id, name: school.name }] });
  });
});
