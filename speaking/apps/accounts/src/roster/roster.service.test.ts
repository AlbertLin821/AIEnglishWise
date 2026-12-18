import bcrypt from 'bcryptjs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import type { Actor } from '../access/rules.js';
import { DEFAULT_STUDENT_PASSWORD } from '../auth/default-password.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RosterService } from './roster.service.js';

// Needs a disposable local database (name ends in _synctest) with the accounts schema applied.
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

describe.skipIf(!url)('roster service', () => {
  if (!url) return;
  const target = new URL(url);
  if (!['localhost', '127.0.0.1', 'postgres'].includes(target.hostname) || !target.pathname.endsWith('_synctest')) {
    throw new Error('Use a disposable local *_synctest database');
  }
  const db = new PrismaService({ datasourceUrl: url });
  const roster = new RosterService(db);
  afterAll(() => db.$disconnect());

  beforeEach(async () => {
    await db.passwordRequest.deleteMany();
    await db.passwordResetCode.deleteMany();
    await db.refreshToken.deleteMany();
    await db.syncJob.deleteMany();
    await db.accountAlias.deleteMany();
    await db.platformLink.deleteMany();
    await db.classPlatformLink.deleteMany();
    await db.rosterClassStudent.deleteMany();
    await db.rosterClassTeacher.deleteMany();
    await db.rosterClass.deleteMany();
    await db.schoolTeacher.deleteMany();
    await db.identity.deleteMany();
    await db.school.deleteMany();
  });

  const hash = bcrypt.hashSync('x', 4);
  const n = () => Math.random().toString(36).slice(2, 10);
  const actorOf = (i: { id: string; role: 'ADMIN' | 'TEACHER' | 'STUDENT' }): Actor => ({ id: i.id, role: i.role });

  const admin = () =>
    db.identity.create({ data: { role: 'ADMIN', account: `admin-${n()}@example.com`, name: 'Admin', passwordHash: hash, speakingEnabled: true, writingEnabled: true } });
  const teacher = (speaking: boolean, writing: boolean) =>
    db.identity.create({ data: { role: 'TEACHER', account: `t-${n()}@example.com`, name: 'Teacher', passwordHash: hash, speakingEnabled: speaking, writingEnabled: writing } });
  const school = (code = 'KS', speaking = true, writing = false) =>
    db.school.create({ data: { name: `School ${code}`, code, speakingDefault: speaking, writingDefault: writing } });
  const join = (schoolId: string, teacherId: string) => db.schoolTeacher.create({ data: { schoolId, teacherId } });

  async function setup() {
    const a = await admin();
    const s = await school('KS', true, false);
    const t = await teacher(true, true);
    await join(s.id, t.id);
    const cls = await roster.createClass(actorOf(t), { schoolId: s.id, name: 'Class 1' });
    return { a, s, t, cls };
  }

  it('lists school teachers to a member teacher and hides the school from an outsider', async () => {
    const { a, s, t } = await setup();
    const outsider = await teacher(true, true);
    const list = (await roster.schoolTeachers(actorOf(t), s.id)) as { id: string; speakingEnabled: boolean }[];
    expect(list.map((x) => x.id)).toEqual([t.id]);
    expect(list[0]).toMatchObject({ speakingEnabled: true, writingEnabled: true });
    expect((await roster.schoolTeachers(actorOf(a), s.id)).length).toBe(1);
    expect((await rejection(roster.schoolTeachers(actorOf(outsider), s.id))).status).toBe(404);
  });

  it('creator becomes lead teacher and the class is queued for sync', async () => {
    const { t, cls } = await setup();
    const row = await db.rosterClassTeacher.findUnique({ where: { classId_teacherId: { classId: cls.id, teacherId: t.id } } });
    expect(row?.lead).toBe(true);
    expect(await db.syncJob.count({ where: { kind: 'class', refId: cls.id } })).toBeGreaterThan(0);
  });

  it('rejects a class creator that lacks a platform the school default needs', async () => {
    const s = await school('SP', true, false);
    const t = await teacher(false, true);
    await join(s.id, t.id);
    const r = await rejection(roster.createClass(actorOf(t), { schoolId: s.id, name: 'X' }));
    expect(r).toEqual({ status: 403, body: { code: 'TEACHER_PLATFORM_MISSING', missing: ['speaking'] } });
  });

  it('assigning a writing-only teacher to a speaking class gives 403 TEACHER_PLATFORM_MISSING', async () => {
    const { a, s, cls } = await setup();
    const writingOnly = await teacher(false, true);
    await join(s.id, writingOnly.id);
    const r = await rejection(roster.putClassTeacher(actorOf(a), cls.id, writingOnly.id, { lead: false }));
    expect(r).toEqual({ status: 403, body: { code: 'TEACHER_PLATFORM_MISSING', missing: ['speaking'] } });
  });

  it('rejects a teacher who does not belong to the school', async () => {
    const { a, cls } = await setup();
    const outsider = await teacher(true, true);
    const r = await rejection(roster.putClassTeacher(actorOf(a), cls.id, outsider.id, { lead: false }));
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('TEACHER_NOT_IN_SCHOOL');
  });

  it('keeps at least one lead', async () => {
    const { a, t, cls } = await setup();
    const r = await rejection(roster.removeClassTeacher(actorOf(a), cls.id, t.id));
    expect(r.body.code).toBe('LAST_LEAD');
  });

  it('a teacher cannot read a same-school class they do not teach (403) and cannot see other schools (404)', async () => {
    const { s, cls } = await setup();
    const other = await teacher(true, true);
    await join(s.id, other.id);
    const r = await rejection(roster.getClass(actorOf(other), cls.id));
    expect(r.status).toBe(403);
    const stranger = await teacher(true, true);
    expect((await rejection(roster.getClass(actorOf(stranger), cls.id))).status).toBe(404);
  });

  it('a teacher resets own student password: authVersion increments, tokens revoked, requests resolved', async () => {
    const { t, cls } = await setup();
    const created = await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    expect(created.account).toBe('KS-1301');
    const fresh = await db.identity.findUniqueOrThrow({ where: { id: created.id } });
    expect(await bcrypt.compare(DEFAULT_STUDENT_PASSWORD, fresh.passwordHash)).toBe(true);
    expect(fresh.mustChangePassword).toBe(true);
    // The student chose a password; a reset brings the default back.
    await db.identity.update({ where: { id: created.id }, data: { passwordHash: hash, mustChangePassword: false } });
    await roster.requestPassword('ks-1301');
    await roster.requestPassword('KS-1301');
    expect(await db.passwordRequest.count({ where: { studentId: created.id, resolvedAt: null } })).toBe(1);
    expect((await roster.listPasswordRequests(actorOf(t))).map((r) => r.account)).toEqual(['KS-1301']);
    await db.refreshToken.create({ data: { identityId: created.id, tokenHash: n(), expiresAt: new Date(Date.now() + 1e6) } });
    const before = await db.identity.findUniqueOrThrow({ where: { id: created.id } });
    await roster.resetPassword(actorOf(t), created.id);
    const after = await db.identity.findUniqueOrThrow({ where: { id: created.id } });
    expect(after.authVersion).toBe(before.authVersion + 1);
    expect(await bcrypt.compare(DEFAULT_STUDENT_PASSWORD, after.passwordHash)).toBe(true);
    expect(after.mustChangePassword).toBe(true);
    expect(await db.refreshToken.count({ where: { identityId: created.id, revokedAt: null } })).toBe(0);
    expect(await db.passwordRequest.count({ where: { studentId: created.id, resolvedAt: null } })).toBe(0);
  });

  it('a teacher cannot reset a student of another teacher', async () => {
    const { s, t, cls } = await setup();
    const created = await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    const other = await teacher(true, true);
    await join(s.id, other.id);
    expect((await rejection(roster.resetPassword(actorOf(other), created.id))).status).toBe(404);
  });

  it('refuses an account that matches an existing one ignoring case', async () => {
    const { t, cls } = await setup();
    await roster.createStudent(actorOf(t), cls.id, { studentNumber: 'ab1', name: 'Amy' });
    const r = await rejection(roster.createStudent(actorOf(t), cls.id, { studentNumber: 'AB1', name: 'Dup' }));
    expect(r).toEqual({ status: 409, body: { code: 'ACCOUNT_TAKEN' } });
  });

  it('moving a student keeps the old account as an alias and drops old class memberships', async () => {
    const { a, s, t, cls } = await setup();
    const s2 = await school('NK', true, true);
    const created = await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    const moved = await roster.moveStudent(created.id, { schoolId: s2.id, studentNumber: '77' });
    expect(moved.account).toBe('NK-77');
    expect((await db.accountAlias.findUnique({ where: { account: 'KS-1301' } }))?.identityId).toBe(created.id);
    const identity = await db.identity.findUniqueOrThrow({ where: { id: created.id } });
    expect(identity).toMatchObject({ account: 'NK-77', schoolId: s2.id });
    expect(await db.rosterClassStudent.count({ where: { studentId: created.id, removedAt: null } })).toBe(0);
    // old account still resolves for a password request
    await roster.requestPassword('KS-1301');
    expect((await roster.listPasswordRequests(actorOf(a))).map((r) => r.account)).toEqual(['NK-77']);
    expect(s.id).not.toBe(s2.id);
  });

  it('import creates, updates and rejects, and revives removed memberships', async () => {
    const { t, cls } = await setup();
    const first = await roster.importStudents(actorOf(t), cls.id, {
      rows: [
        { studentNumber: '1', name: 'One' },
        { studentNumber: '2', name: 'Two' },
        { studentNumber: '2', name: 'Dup' },
        { studentNumber: 'bad number', name: 'Bad' },
      ],
    });
    expect(first).toEqual({
      created: 2,
      updated: 0,
      rejected: [
        { row: 3, code: 'DUPLICATE_IN_FILE' },
        { row: 4, code: 'INVALID_STUDENT_NUMBER' },
      ],
    });
    const one = await db.identity.findUniqueOrThrow({ where: { account: 'KS-1' } });
    expect(await bcrypt.compare(DEFAULT_STUDENT_PASSWORD, one.passwordHash)).toBe(true);
    expect(one.mustChangePassword).toBe(true);
    await db.identity.update({ where: { id: one.id }, data: { passwordHash: hash, mustChangePassword: false } });
    await roster.removeStudent(actorOf(t), cls.id, one.id);
    expect((await roster.getClass(actorOf(t), cls.id)).students.map((x) => x.account)).toEqual(['KS-2']);
    const second = await roster.importStudents(actorOf(t), cls.id, { rows: [{ studentNumber: '1', name: 'Uno' }] });
    expect(second).toEqual({ created: 0, updated: 1, rejected: [] });
    // Importing a student who already exists leaves the password alone.
    expect(await db.identity.findUniqueOrThrow({ where: { id: one.id } })).toMatchObject({ passwordHash: hash, mustChangePassword: false });
    const detail = await roster.getClass(actorOf(t), cls.id);
    expect(detail.students.map((x) => x.name).sort()).toEqual(['Two', 'Uno']);
    expect(await db.rosterClassStudent.count({ where: { classId: cls.id } })).toBe(2);
  });

  it('import rejects a student that belongs to another school', async () => {
    const { t, cls } = await setup();
    const other = await school('NK', true, true);
    await db.identity.create({ data: { role: 'STUDENT', account: 'KS-9', name: 'Far', passwordHash: hash, schoolId: other.id } });
    const out = await roster.importStudents(actorOf(t), cls.id, { rows: [{ studentNumber: '9', name: 'Far' }] });
    expect(out.rejected).toEqual([{ row: 1, code: 'STUDENT_IN_OTHER_SCHOOL' }]);
  });

  it('only admins may change class platforms and the change is checked against teachers', async () => {
    const { a, t, cls } = await setup();
    await db.identity.update({ where: { id: t.id }, data: { writingEnabled: false } });
    const r = await rejection(roster.setClassPlatforms(cls.id, { speakingOverride: true, writingOverride: true }));
    expect(r.body).toEqual({ code: 'TEACHER_PLATFORM_MISSING', missing: ['writing'], teacherIds: [t.id] });
    await roster.setClassPlatforms(cls.id, { speakingOverride: null, writingOverride: false });
    expect((await roster.getClass(actorOf(a), cls.id)).platforms).toEqual(['speaking']);
  });

  it('two concurrent removals of the two leads leave the class with a lead', async () => {
    const { a, s, t, cls } = await setup();
    const second = await teacher(true, true);
    await join(s.id, second.id);
    await roster.putClassTeacher(actorOf(a), cls.id, second.id, { lead: true });
    for (let round = 0; round < 3; round++) {
      await db.rosterClassTeacher.createMany({ data: [t.id, second.id].map((teacherId) => ({ classId: cls.id, teacherId, lead: true })), skipDuplicates: true });
      await db.rosterClassTeacher.updateMany({ where: { classId: cls.id }, data: { lead: true } });
      const results = await Promise.allSettled([
        roster.removeClassTeacher(actorOf(a), cls.id, t.id),
        roster.removeClassTeacher(actorOf(a), cls.id, second.id),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(await db.rosterClassTeacher.count({ where: { classId: cls.id, lead: true } })).toBe(1);
    }
  });

  it('a concurrent duplicate school code gives 409 SCHOOL_EXISTS, never a 500', async () => {
    const input = (name: string) => ({ name, code: 'DUP', speakingDefault: true, writingDefault: true });
    const results = await Promise.allSettled([roster.createSchool(input('One')), roster.createSchool(input('Two'))]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect((failed.reason as { getStatus(): number }).getStatus()).toBe(409);
  });

  it('a teacher sees only the classes they teach on a password request row; admins see all', async () => {
    const { a, s, t, cls } = await setup();
    const other = await teacher(true, true);
    await join(s.id, other.id);
    const otherClass = await roster.createClass(actorOf(other), { schoolId: s.id, name: 'Secret Class' });
    const created = await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    await db.rosterClassStudent.create({ data: { classId: otherClass.id, studentId: created.id } });
    await roster.requestPassword('KS-1301');
    const mine = await roster.listPasswordRequests(actorOf(t));
    expect(mine.map((r) => r.classes)).toEqual([[{ id: cls.id, name: 'Class 1' }]]);
    const all = await roster.listPasswordRequests(actorOf(a));
    expect(all[0]?.classes.map((c) => c.name).sort()).toEqual(['Class 1', 'Secret Class']);
  });

  it('a co-teacher cannot delete the class, change lead flags or remove another teacher (403 LEAD_ONLY)', async () => {
    const { s, t, cls } = await setup();
    const co = await teacher(true, true);
    const third = await teacher(true, true);
    await join(s.id, co.id);
    await join(s.id, third.id);
    await roster.putClassTeacher(actorOf(t), cls.id, co.id, { lead: false });
    const leadOnly = { status: 403, body: { code: 'LEAD_ONLY' } };
    expect(await rejection(roster.deleteClass(actorOf(co), cls.id))).toEqual(leadOnly);
    expect(await rejection(roster.putClassTeacher(actorOf(co), cls.id, co.id, { lead: true }))).toEqual(leadOnly);
    expect(await rejection(roster.putClassTeacher(actorOf(co), cls.id, t.id, { lead: false }))).toEqual(leadOnly);
    expect(await rejection(roster.putClassTeacher(actorOf(co), cls.id, third.id, { lead: true }))).toEqual(leadOnly);
    expect(await rejection(roster.removeClassTeacher(actorOf(co), cls.id, t.id))).toEqual(leadOnly);
    // allowed: add a non-lead co-teacher, then remove themselves
    await roster.putClassTeacher(actorOf(co), cls.id, third.id, { lead: false });
    await roster.removeClassTeacher(actorOf(co), cls.id, co.id);
    const rows = await db.rosterClassTeacher.findMany({ where: { classId: cls.id }, orderBy: { lead: 'desc' } });
    expect(rows.map((r) => [r.teacherId, r.lead])).toEqual([
      [t.id, true],
      [third.id, false],
    ]);
    expect((await db.rosterClass.findUniqueOrThrow({ where: { id: cls.id } })).deletedAt).toBeNull();
  });

  it('a lead teacher may change lead flags, remove another teacher and delete the class', async () => {
    const { s, t, cls } = await setup();
    const co = await teacher(true, true);
    await join(s.id, co.id);
    await roster.putClassTeacher(actorOf(t), cls.id, co.id, { lead: false });
    await roster.putClassTeacher(actorOf(t), cls.id, co.id, { lead: true });
    await roster.putClassTeacher(actorOf(t), cls.id, co.id, { lead: false });
    await roster.removeClassTeacher(actorOf(t), cls.id, co.id);
    await roster.deleteClass(actorOf(t), cls.id);
    expect((await db.rosterClass.findUniqueOrThrow({ where: { id: cls.id } })).deletedAt).not.toBeNull();
  });

  it('moving a student within the same school keeps class memberships and aliases the old account', async () => {
    const { s, t, cls } = await setup();
    const created = await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    const moved = await roster.moveStudent(created.id, { schoolId: s.id, studentNumber: '1302' });
    expect(moved.account).toBe('KS-1302');
    expect((await db.accountAlias.findUnique({ where: { account: 'KS-1301' } }))?.identityId).toBe(created.id);
    expect(await db.rosterClassStudent.count({ where: { studentId: created.id, removedAt: null } })).toBe(1);
  });

  it('class detail exposes platform local ids from the class links, null when not synced', async () => {
    const { a, cls } = await setup();
    expect(await roster.getClass(actorOf(a), cls.id)).toMatchObject({ speakingLocalId: null, writingLocalId: null });
    await db.classPlatformLink.create({ data: { classId: cls.id, platform: 'speaking', localId: 'sp-42' } });
    expect(await roster.getClass(actorOf(a), cls.id)).toMatchObject({ speakingLocalId: 'sp-42', writingLocalId: null });
  });

  it('validates school codes', async () => {
    const r = await rejection(roster.createSchool({ name: 'Bad', code: 'x', speakingDefault: true, writingDefault: true }));
    expect(r).toEqual({ status: 400, body: { code: 'INVALID_SCHOOL_CODE' } });
    const ok = await roster.createSchool({ name: 'Good', code: 'ab12', speakingDefault: true, writingDefault: true });
    expect(ok.code).toBe('AB12');
  });

  it('moving a class to another school moves its students and teachers and keeps old accounts as aliases', async () => {
    const { s, t, cls } = await setup();
    const s2 = await school('NK', true, true);
    const amy = await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    await db.syncJob.deleteMany();
    await roster.moveClass(cls.id, { schoolId: s2.id });
    expect((await db.rosterClass.findUniqueOrThrow({ where: { id: cls.id } })).schoolId).toBe(s2.id);
    expect(await db.identity.findUniqueOrThrow({ where: { id: amy.id } })).toMatchObject({ account: 'NK-1301', schoolId: s2.id });
    expect((await db.accountAlias.findUnique({ where: { account: 'KS-1301' } }))?.identityId).toBe(amy.id);
    expect(await db.rosterClassStudent.count({ where: { studentId: amy.id, classId: cls.id, removedAt: null } })).toBe(1);
    // the teacher now belongs to both schools
    expect((await db.schoolTeacher.findMany({ where: { teacherId: t.id } })).map((m) => m.schoolId).sort()).toEqual([s.id, s2.id].sort());
    expect(await db.syncJob.count({ where: { kind: 'class', refId: cls.id } })).toBeGreaterThan(0);
  });

  it('refuses to move a class when a student is also in a class that stays behind', async () => {
    const { s, t, cls } = await setup();
    const s2 = await school('NK', true, true);
    const amy = await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    const other = await roster.createClass(actorOf(t), { schoolId: s.id, name: 'Class 2' });
    await db.rosterClassStudent.create({ data: { classId: other.id, studentId: amy.id } });
    const r = await rejection(roster.moveClass(cls.id, { schoolId: s2.id }));
    expect(r).toMatchObject({ status: 409, body: { code: 'STUDENT_IN_OTHER_CLASS', students: ['Amy'] } });
    expect((await db.rosterClass.findUniqueOrThrow({ where: { id: cls.id } })).schoolId).toBe(s.id);
  });

  it('refuses to move a class when a new account is already taken', async () => {
    const { t, cls } = await setup();
    const s2 = await school('NK', true, true);
    await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    await db.identity.create({ data: { role: 'STUDENT', account: 'NK-1301', name: 'Other', passwordHash: hash, schoolId: s2.id } });
    const r = await rejection(roster.moveClass(cls.id, { schoolId: s2.id }));
    expect(r).toMatchObject({ status: 409, body: { code: 'ACCOUNT_TAKEN', accounts: ['NK-1301'] } });
  });

  it('moving a teacher brings their classes and leaves the old school', async () => {
    const { s, t, cls } = await setup();
    const s2 = await school('NK', true, true);
    const amy = await roster.createStudent(actorOf(t), cls.id, { studentNumber: '1301', name: 'Amy' });
    const result = await roster.moveTeacher(t.id, { fromSchoolId: s.id, toSchoolId: s2.id });
    expect(result.classIds).toEqual([cls.id]);
    expect((await db.schoolTeacher.findMany({ where: { teacherId: t.id } })).map((m) => m.schoolId)).toEqual([s2.id]);
    expect((await db.rosterClass.findUniqueOrThrow({ where: { id: cls.id } })).schoolId).toBe(s2.id);
    expect((await db.identity.findUniqueOrThrow({ where: { id: amy.id } })).account).toBe('NK-1301');
  });

  it('moving a teacher with no classes only changes the school membership', async () => {
    const s = await school('KS', true, false);
    const s2 = await school('NK', true, true);
    const t = await teacher(true, true);
    await join(s.id, t.id);
    await roster.moveTeacher(t.id, { fromSchoolId: s.id, toSchoolId: s2.id });
    expect((await db.schoolTeacher.findMany({ where: { teacherId: t.id } })).map((m) => m.schoolId)).toEqual([s2.id]);
  });

  it('deletes an empty school with its teacher memberships and keeps the teacher account', async () => {
    const s = await school('KS', true, false);
    const t = await teacher(true, true);
    await join(s.id, t.id);
    await roster.deleteSchool(s.id);
    expect(await db.school.count({ where: { id: s.id } })).toBe(0);
    expect(await db.schoolTeacher.count({ where: { teacherId: t.id } })).toBe(0);
    expect(await db.identity.count({ where: { id: t.id } })).toBe(1);
  });

  it('refuses to delete a school that has a class, even a deleted one (409 SCHOOL_NOT_EMPTY)', async () => {
    const { s, t, cls } = await setup();
    expect(await rejection(roster.deleteSchool(s.id))).toMatchObject({ status: 409, body: { code: 'SCHOOL_NOT_EMPTY' } });
    await roster.deleteClass(actorOf(t), cls.id);
    expect(await rejection(roster.deleteSchool(s.id))).toMatchObject({ status: 409, body: { code: 'SCHOOL_NOT_EMPTY' } });
    expect(await db.school.count({ where: { id: s.id } })).toBe(1);
  });
});
