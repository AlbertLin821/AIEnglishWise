import bcrypt from 'bcryptjs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '../prisma/prisma.service.js';
import { RosterService } from '../roster/roster.service.js';
import { StaffService } from './staff.service.js';

const url = process.env.ACCOUNTS_TEST_DATABASE_URL;

async function rejection(promise: Promise<unknown>): Promise<{ status: number; body: Record<string, unknown> }> {
  try {
    await promise;
  } catch (error) {
    const e = error as { getStatus?: () => number; getResponse?: () => unknown };
    if (e.getStatus && e.getResponse) return { status: e.getStatus(), body: e.getResponse() as Record<string, unknown> };
    throw error;
  }
  throw new Error('expected a rejection');
}

describe.skipIf(!url)('staff service', () => {
  if (!url) return;
  const target = new URL(url);
  if (!['localhost', '127.0.0.1', 'postgres'].includes(target.hostname) || !target.pathname.endsWith('_synctest')) {
    throw new Error('Use a disposable local *_synctest database');
  }
  const db = new PrismaService({ datasourceUrl: url });
  const staff = new StaffService(db);
  const roster = new RosterService(db);
  afterAll(() => db.$disconnect());

  beforeEach(async () => {
    await db.passwordRequest.deleteMany();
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

  const hash = bcrypt.hashSync('x', 4);
  const admin = () =>
    db.identity.create({ data: { role: 'ADMIN', account: 'admin@example.com', name: 'Admin', passwordHash: hash, speakingEnabled: true, writingEnabled: true } });

  it('creates a teacher in schools, lowercases the email and queues sync', async () => {
    const a = await admin();
    const school = await db.school.create({ data: { name: 'S', code: 'KS', speakingDefault: true, writingDefault: false } });
    const created = await staff.create({ id: a.id, role: 'ADMIN' }, {
      name: 'Lin',
      email: 'Lin@Example.com',
      password: 'longpassword',
      role: 'TEACHER',
      speakingEnabled: true,
      writingEnabled: false,
      schoolIds: [school.id],
    });
    expect(created.account).toBe('lin@example.com');
    expect(await db.schoolTeacher.count({ where: { teacherId: created.id } })).toBe(1);
    expect(await db.syncJob.count({ where: { kind: 'identity', refId: created.id } })).toBeGreaterThan(0);
    const dup = await rejection(
      staff.create({ id: a.id, role: 'ADMIN' }, { name: 'X', email: 'LIN@example.com', password: 'longpassword', role: 'TEACHER', speakingEnabled: true, writingEnabled: true, schoolIds: [] }),
    );
    expect(dup).toEqual({ status: 409, body: { code: 'ACCOUNT_TAKEN' } });
  });

  it('turning off speaking for a teacher who leads a speaking class gives TEACHER_PLATFORM_IN_USE', async () => {
    const a = await admin();
    const school = await db.school.create({ data: { name: 'S', code: 'KS', speakingDefault: true, writingDefault: false } });
    const t = await staff.create({ id: a.id, role: 'ADMIN' }, {
      name: 'Lin',
      email: 'lin@example.com',
      password: 'longpassword',
      role: 'TEACHER',
      speakingEnabled: true,
      writingEnabled: true,
      schoolIds: [school.id],
    });
    const cls = await roster.createClass({ id: t.id, role: 'TEACHER' }, { schoolId: school.id, name: 'C' });
    const r = await rejection(staff.update({ id: a.id, role: 'ADMIN' }, t.id, { speakingEnabled: false }));
    expect(r).toEqual({ status: 403, body: { code: 'TEACHER_PLATFORM_IN_USE', classIds: [cls.id] } });
    // writing is not needed by that class, so it may be turned off
    const ok = await staff.update({ id: a.id, role: 'ADMIN' }, t.id, { writingEnabled: false });
    expect(ok.writingEnabled).toBe(false);
  });

  it('disabling revokes sessions and bumps authVersion; tree groups staff', async () => {
    const a = await admin();
    const school = await db.school.create({ data: { name: 'S', code: 'KS', speakingDefault: true, writingDefault: false } });
    const t = await staff.create({ id: a.id, role: 'ADMIN' }, { name: 'Lin', email: 'lin@example.com', password: 'longpassword', role: 'TEACHER', speakingEnabled: true, writingEnabled: true, schoolIds: [school.id] });
    const free = await staff.create({ id: a.id, role: 'ADMIN' }, { name: 'Free', email: 'free@example.com', password: 'longpassword', role: 'TEACHER', speakingEnabled: true, writingEnabled: true, schoolIds: [] });
    await db.refreshToken.create({ data: { identityId: t.id, tokenHash: 'h1', expiresAt: new Date(Date.now() + 1e6) } });
    const before = await db.identity.findUniqueOrThrow({ where: { id: t.id } });
    const out = await staff.update({ id: a.id, role: 'ADMIN' }, t.id, { disabled: true });
    expect(out.disabledAt).not.toBeNull();
    const after = await db.identity.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.authVersion).toBe(before.authVersion + 1);
    expect(await db.refreshToken.count({ where: { identityId: t.id, revokedAt: null } })).toBe(0);

    const tree = await staff.tree();
    expect(tree.admins.map((s) => s.id)).toEqual([a.id]);
    expect(tree.unassigned.map((s) => s.id)).toEqual([free.id]);
    expect(tree.schools).toHaveLength(1);
    expect(tree.schools[0]!.teachers.map((s) => s.id)).toEqual([t.id]);
    expect(tree.schools[0]!.teachers[0]).toMatchObject({ speakingLocalId: null, writingLocalId: null });
  });

  it('platform-off racing a class assignment never leaves a teacher on a class they lack the platform for', async () => {
    const a = await admin();
    const school = await db.school.create({ data: { name: 'S', code: 'KS', speakingDefault: true, writingDefault: false } });
    const actor = { id: a.id, role: 'ADMIN' as const };
    const lead = await staff.create(actor, { name: 'Lead', email: 'lead@example.com', password: 'longpassword', role: 'TEACHER', speakingEnabled: true, writingEnabled: true, schoolIds: [school.id] });
    const cls = await roster.createClass({ id: lead.id, role: 'TEACHER' }, { schoolId: school.id, name: 'C' });
    for (let round = 0; round < 5; round++) {
      const t = await staff.create(actor, { name: 'T', email: `t${round}@example.com`, password: 'longpassword', role: 'TEACHER', speakingEnabled: true, writingEnabled: true, schoolIds: [school.id] });
      await Promise.allSettled([
        roster.putClassTeacher(actor, cls.id, t.id, { lead: false }),
        staff.update(actor, t.id, { speakingEnabled: false }),
      ]);
      const [row, fresh] = await Promise.all([
        db.rosterClassTeacher.findUnique({ where: { classId_teacherId: { classId: cls.id, teacherId: t.id } } }),
        db.identity.findUniqueOrThrow({ where: { id: t.id } }),
      ]);
      expect(Boolean(row) && !fresh.speakingEnabled).toBe(false);
    }
  });

  it('refuses to disable or demote yourself', async () => {
    const a = await admin();
    const r = await rejection(staff.update({ id: a.id, role: 'ADMIN' }, a.id, { disabled: true }));
    expect(r.body.code).toBe('CANNOT_MODIFY_SELF');
  });
});
