import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { afterAll, describe, expect, it } from 'vitest';

import { JwtStrategy } from '../auth/strategies/jwt.strategy.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RecordingRunsService } from '../attempts/recording-runs.service.js';
import { SessionsService } from '../exams/sessions.service.js';
import { classResultsQuery } from '../users/class-results-query.js';
import { TeachingService } from '../users/teaching.module.js';
import { InternalRosterService, type ClassPush, type IdentityPush } from './internal-roster.service.js';

// Use a disposable database: these tests create users and classes and never clean the dev database.
const url = process.env.ROSTER_TEST_DATABASE_URL;
describe.skipIf(!url)('internal roster pushes with PostgreSQL', () => {
  if (!url) return;
  const target = new URL(url);
  if (!['localhost', '127.0.0.1', 'postgres'].includes(target.hostname) || !/_(synctest|test)$/.test(target.pathname)) {
    throw new Error('Use a disposable local *_synctest or *_test database');
  }
  const db = new PrismaService({ datasources: { db: { url } } });
  const roster = new InternalRosterService(db);
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const strategy = new JwtStrategy({ getOrThrow: () => publicKey } as never, db);
  const createdIdentities: string[] = [];
  const createdClasses: string[] = [];

  afterAll(async () => {
    // Best effort on a disposable database: assessed history may block deletes by design.
    const users = { userId: { in: (await db.user.findMany({ where: { identityId: { in: createdIdentities } }, select: { id: true } })).map(row => row.id) } };
    await db.recording.deleteMany({ where: { attempt: users } }).catch(() => undefined);
    await db.attempt.deleteMany({ where: users }).catch(() => undefined);
    await db.examSession.deleteMany({ where: users }).catch(() => undefined);
    await db.exam.deleteMany({ where: { scopeClass: { rosterClassId: { in: createdClasses } } } }).catch(() => undefined);
    await db.speakingClass.deleteMany({ where: { rosterClassId: { in: createdClasses } } }).catch(() => undefined);
    await db.user.deleteMany({ where: { identityId: { in: createdIdentities } } }).catch(() => undefined);
    await db.$disconnect();
  });

  const tag = randomUUID().slice(0, 8);
  function identity(role: IdentityPush['role'], patch: Partial<IdentityPush> = {}) {
    const id = randomUUID();
    createdIdentities.push(id);
    const account = role === 'STUDENT' ? `KS-${tag}-${createdIdentities.length}` : `${role.toLowerCase()}-${tag}-${createdIdentities.length}@example.invalid`;
    const body: IdentityPush = { role, account, name: `${role} ${createdIdentities.length}`, authVersion: 0, enabled: true, readOnly: false, disabled: false, ...patch };
    return { id, body };
  }
  async function pushed(role: IdentityPush['role'], patch: Partial<IdentityPush> = {}) {
    const made = identity(role, patch);
    const { localId } = await roster.putIdentity(made.id, made.body);
    return { ...made, localId };
  }
  const claims = (sub: string, av: number) => ({ sub, av, role: 'STUDENT' as const, platforms: ['speaking' as const], name: 'x' });
  function newClass() {
    const id = randomUUID();
    createdClasses.push(id);
    return id;
  }
  /** A push of a class that exists (or is created) here always returns its local id. */
  async function putOpen(rosterClassId: string, body: ClassPush): Promise<{ localId: string }> {
    const { localId } = await roster.putClass(rosterClassId, body);
    if (!localId) throw new Error('expected a local class id');
    return { localId };
  }
  async function counts(classLocalId: string) {
    return {
      classes: await db.speakingClass.count({ where: { rosterClassId: { in: createdClasses } } }),
      members: await db.classMember.count({ where: { classId: classLocalId } }),
      teachers: await db.classTeacher.count({ where: { classId: classLocalId } }),
      users: await db.user.count({ where: { identityId: { in: createdIdentities } } }),
    };
  }

  it('maps a student identity to a local user with a derived email and an unusable password', async () => {
    const student = await pushed('STUDENT');
    const row = await db.user.findUniqueOrThrow({ where: { id: student.localId } });
    expect(row).toMatchObject({ identityId: student.id, role: 'STUDENT', email: `${student.body.account.toLowerCase()}@students.aienglishwise.local`, name: student.body.name, platformEnabled: true, platformReadOnly: false });
    expect(row.passwordHash.startsWith('$2')).toBe(false);
    const again = await roster.putIdentity(student.id, { ...student.body, name: 'Renamed' });
    expect(again.localId).toBe(student.localId);
    expect((await db.user.findUniqueOrThrow({ where: { id: student.localId } })).name).toBe('Renamed');
  });

  it('rejects a token with a stale auth version after an identity push (Review Focus 2)', async () => {
    const student = await pushed('STUDENT', { authVersion: 3 });
    await expect(strategy.validate(claims(student.id, 2))).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(strategy.validate(claims(student.id, 3))).resolves.toMatchObject({ id: student.localId, readOnly: false });
  });

  it('keeps a migrated email and school through sync until the account changes', async () => {
    const lead = await pushed('TEACHER');
    const account = `legacy-${tag}@example.invalid`;
    const made = identity('STUDENT', { account });
    const legacy = await db.user.create({
      data: { email: account, name: 'Legacy', role: 'STUDENT', passwordHash: 'fixture', identityId: made.id, schoolName: 'Old' },
    });
    await roster.putIdentity(made.id, { ...made.body, authVersion: 1 });
    await putOpen(newClass(), {
      name: 'Mixed', schoolName: 'Unclassified', enabled: true, teachers: [{ identityId: lead.id, lead: true }],
      studentIds: [made.id], preserveSchoolFor: [made.id],
    });
    expect(await db.user.findUniqueOrThrow({ where: { id: legacy.id } })).toMatchObject({ email: account, schoolName: 'Old', identityAuthVersion: 1 });
    const changed = `NEW-${tag}`;
    await roster.putIdentity(made.id, { ...made.body, account: changed, authVersion: 2 });
    expect((await db.user.findUniqueOrThrow({ where: { id: legacy.id } })).email).toBe(`${changed.toLowerCase()}@students.aienglishwise.local`);
  });

  it('keeps a disabled identity row but rejects its tokens, and marks read-only identities', async () => {
    const student = await pushed('STUDENT');
    await roster.putIdentity(student.id, { ...student.body, disabled: true });
    const row = await db.user.findUniqueOrThrow({ where: { id: student.localId } });
    expect(row).toMatchObject({ platformEnabled: false, platformReadOnly: false, deletedAt: null });
    await expect(strategy.validate(claims(student.id, 0))).rejects.toBeInstanceOf(UnauthorizedException);
    await roster.putIdentity(student.id, { ...student.body, enabled: false, readOnly: true });
    await expect(strategy.validate(claims(student.id, 0))).resolves.toMatchObject({ readOnly: true });
    await roster.putIdentity(student.id, student.body);
    await expect(strategy.validate(claims(student.id, 0))).resolves.toMatchObject({ readOnly: false });
  });

  it('refuses to take over an existing email unless the link names that row', async () => {
    const made = identity('TEACHER');
    const legacy = await db.user.create({ data: { email: made.body.account, name: 'Legacy', role: 'TEACHER', passwordHash: 'fixture' } });
    try {
      await expect(roster.putIdentity(made.id, made.body)).rejects.toMatchObject({ response: { code: 'EMAIL_IN_USE' } });
      await expect(roster.putIdentity(made.id, made.body, randomUUID())).rejects.toMatchObject({ response: { code: 'EMAIL_IN_USE' } });
      const linked = await roster.putIdentity(made.id, made.body, legacy.id);
      expect(linked.localId).toBe(legacy.id);
      expect((await db.user.findUniqueOrThrow({ where: { id: legacy.id } })).identityId).toBe(made.id);
    } finally {
      await db.user.deleteMany({ where: { id: legacy.id } });
    }
  });

  it('upserts a class with its lead, co-teachers and students, idempotently', async () => {
    const [lead, co, s1, s2] = [await pushed('TEACHER'), await pushed('TEACHER'), await pushed('STUDENT'), await pushed('STUDENT')];
    const classId = newClass();
    const body: ClassPush = { name: `Class ${tag}`, schoolName: 'Kaohsiung School', enabled: true, teachers: [{ identityId: co.id, lead: false }, { identityId: lead.id, lead: true }], studentIds: [s1.id, s2.id] };
    const { localId } = await putOpen(classId, body);
    const room = await db.speakingClass.findUniqueOrThrow({ where: { id: localId }, include: { assistants: true, members: true } });
    expect(room).toMatchObject({ rosterClassId: classId, name: body.name, teacherId: lead.localId, platformEnabled: true, deletedAt: null });
    expect(room.assistants.map(row => row.teacherId)).toEqual([co.localId]);
    expect(room.members.filter(row => !row.removedAt).map(row => row.userId).sort()).toEqual([s1.localId, s2.localId].sort());

    const before = await counts(localId);
    const second = await putOpen(classId, body);
    expect(second.localId).toBe(localId);
    expect(await counts(localId)).toEqual(before);
  });

  it('sets removedAt for a student dropped from the class and clears it when re-added', async () => {
    const [lead, s1, s2] = [await pushed('TEACHER'), await pushed('STUDENT'), await pushed('STUDENT')];
    const classId = newClass();
    const body: ClassPush = { name: `Drop ${tag}`, schoolName: 'S', enabled: true, teachers: [{ identityId: lead.id, lead: true }], studentIds: [s1.id, s2.id] };
    const { localId } = await putOpen(classId, body);
    await putOpen(classId, { ...body, studentIds: [s1.id] });
    const removed = await db.classMember.findUniqueOrThrow({ where: { classId_userId: { classId: localId, userId: s2.localId } } });
    const kept = await db.classMember.findUniqueOrThrow({ where: { classId_userId: { classId: localId, userId: s1.localId } } });
    expect(removed.removedAt).toBeInstanceOf(Date);
    expect(kept.removedAt).toBeNull();
    await putOpen(classId, body);
    expect((await db.classMember.findUniqueOrThrow({ where: { classId_userId: { classId: localId, userId: s2.localId } } })).removedAt).toBeNull();
  });

  it('keeps the class row when the platform is closed for the class', async () => {
    const [lead, s1] = [await pushed('TEACHER'), await pushed('STUDENT')];
    const classId = newClass();
    const body: ClassPush = { name: `Closed ${tag}`, schoolName: 'S', enabled: true, teachers: [{ identityId: lead.id, lead: true }], studentIds: [s1.id] };
    const { localId } = await putOpen(classId, body);
    const closed = await putOpen(classId, { ...body, enabled: false });
    expect(closed.localId).toBe(localId);
    const room = await db.speakingClass.findUniqueOrThrow({ where: { id: localId }, include: { members: true } });
    expect(room).toMatchObject({ platformEnabled: false, deletedAt: null });
    expect(room.members.filter(row => !row.removedAt)).toHaveLength(1);
  });

  it('rejects unknown identities and a new class without teachers', async () => {
    const lead = await pushed('TEACHER');
    const missing = randomUUID();
    await expect(roster.putClass(newClass(), { name: 'x', schoolName: 'S', enabled: true, teachers: [{ identityId: lead.id, lead: true }], studentIds: [missing] }))
      .rejects.toMatchObject({ response: { code: 'UNKNOWN_IDENTITY', identityIds: [missing] } });
    await expect(roster.putClass(newClass(), { name: 'x', schoolName: 'S', enabled: true, teachers: [], studentIds: [] }))
      .rejects.toMatchObject({ response: { code: 'CLASS_WITHOUT_TEACHER' } });
  });

  it('a closed class the platform never had is a no-op with localId null (no teacher needed)', async () => {
    const classId = newClass();
    const result = await roster.putClass(classId, { name: `Never ${tag}`, schoolName: 'S', enabled: false, teachers: [], studentIds: [] });
    expect(result).toEqual({ localId: null });
    expect(await db.speakingClass.count({ where: { rosterClassId: classId } })).toBe(0);
  });

  async function classWithPublication() {
    const [lead, student, other] = [await pushed('TEACHER'), await pushed('STUDENT'), await pushed('STUDENT')];
    const rosterId = newClass();
    const body: ClassPush = { name: `Activity ${tag}`, schoolName: 'S', enabled: true, teachers: [{ identityId: lead.id, lead: true }], studentIds: [student.id, other.id] };
    const { localId: classId } = await putOpen(rosterId, body);
    const exam = await db.exam.create({ data: { name: 'Closed class check', type: 'IELTS', classId } });
    const task = await db.task.create({ data: { examId: exam.id, taskType: 'READ_ALOUD', order: 1, title: 'Read aloud', prompt: 'Read the text aloud.', timing: { answerSec: 30 }, content: { text: 'Read this sentence aloud.' } } });
    const publication = await db.examPublication.create({ data: { classId, examId: exam.id, maxRuns: 3 } });
    const teacherActor = { id: lead.localId, role: 'TEACHER' } as never;
    return { lead, student, other, rosterId, body, classId, exam, task, publication, teacherActor };
  }
  const closed = { response: { code: 'CLASS_PLATFORM_CLOSED' } };

  it('blocks new activity in a closed class but keeps past results readable (Finding A)', async () => {
    const sessions = new SessionsService(db);
    const teaching = new TeachingService(db);
    const runs = new RecordingRunsService(db);
    const ctx = await classWithPublication();
    const open = await sessions.create(ctx.student.localId, ctx.exam.id, ctx.classId);
    const past = await db.attempt.create({ data: { taskId: ctx.task.id, userId: ctx.student.localId, classId: ctx.classId, sessionId: open.id, mode: 'EXAM', questionIndex: 0, promptSnapshot: 'Read.' } });
    await db.recording.create({ data: { attemptId: past.id, objectKey: randomUUID(), durationMs: 5000, sizeBytes: 1, mimeType: 'audio/webm' } });

    await putOpen(ctx.rosterId, { ...ctx.body, enabled: false });
    // A publication left active (for example a stale row) still cannot start anything.
    await db.examPublication.update({ where: { id: ctx.publication.id }, data: { active: true } });
    await expect(sessions.create(ctx.other.localId, ctx.exam.id, ctx.classId)).rejects.toMatchObject(closed);
    await expect(teaching.publish(ctx.teacherActor, ctx.classId, { examId: ctx.exam.id, maxRuns: 1, feedbackLocale: null, active: true, adviceLimit: 0 })).rejects.toMatchObject(closed);
    await expect(runs.reserve(ctx.other.localId, { id: randomUUID(), taskId: ctx.task.id, questionIndex: 0, mode: 'PRACTICE' })).rejects.toMatchObject(closed);

    const results = await teaching.results(ctx.teacherActor, ctx.classId, classResultsQuery.parse({}));
    expect(results).toMatchObject({ total: 1 });
  });

  it('expires a removed student\'s open sessions and closes the class on enabled:false (Finding B)', async () => {
    const ctx = await classWithPublication();
    const session = (userId: string) => db.examSession.create({ data: { examId: ctx.exam.id, userId, classId: ctx.classId, mode: 'EXAM', status: 'IN_PROGRESS' } });
    const removed = await session(ctx.student.localId);
    const staying = await session(ctx.other.localId);

    await putOpen(ctx.rosterId, { ...ctx.body, studentIds: [ctx.other.id] });
    expect((await db.examSession.findUniqueOrThrow({ where: { id: removed.id } })).status).toBe('EXPIRED');
    expect((await db.examSession.findUniqueOrThrow({ where: { id: staying.id } })).status).toBe('IN_PROGRESS');
    expect((await db.examPublication.findUniqueOrThrow({ where: { id: ctx.publication.id } })).active).toBe(true);

    await putOpen(ctx.rosterId, { ...ctx.body, studentIds: [ctx.other.id], enabled: false });
    expect((await db.examSession.findUniqueOrThrow({ where: { id: staying.id } })).status).toBe('EXPIRED');
    expect((await db.examPublication.findUniqueOrThrow({ where: { id: ctx.publication.id } })).active).toBe(false);
    expect(await db.speakingClass.count({ where: { id: ctx.classId, deletedAt: null } })).toBe(1);
  });
});
