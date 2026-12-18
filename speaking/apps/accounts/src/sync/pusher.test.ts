import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '../prisma/prisma.service.js';
import { enqueueAll, enqueueClass, enqueueIdentity, identityView } from './outbox.js';
import type { ClassPush, IdentityPush, PlatformClient } from './platform-client.js';
import { PusherService } from './pusher.js';

// Needs a disposable local database (name ends in _synctest) with the accounts schema applied.
const url = process.env.ACCOUNTS_TEST_DATABASE_URL;

class FakeClient implements PlatformClient {
  calls: { op: 'identity' | 'class'; platform: string; id: string; body: IdentityPush | ClassPush }[] = [];
  failNext = 0;
  nullClassOn?: string;
  async putIdentity(platform: string, id: string, body: IdentityPush) {
    return this.record('identity', platform, id, body);
  }
  async putClass(platform: string, id: string, body: ClassPush): Promise<{ localId: string | null }> {
    const out = await this.record('class', platform, id, body);
    return platform === this.nullClassOn ? { localId: null } : out;
  }
  private async record(op: 'identity' | 'class', platform: string, id: string, body: IdentityPush | ClassPush) {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error('platform down');
    }
    this.calls.push({ op, platform, id, body });
    return { localId: `${platform}-${id.slice(0, 8)}` };
  }
}

describe.skipIf(!url)('sync outbox and pusher', () => {
  if (!url) return;
  const target = new URL(url);
  if (!['localhost', '127.0.0.1', 'postgres'].includes(target.hostname) || !target.pathname.endsWith('_synctest')) {
    throw new Error('Use a disposable local *_synctest database');
  }
  const db = new PrismaService({ datasourceUrl: url });
  const pusher = new PusherService(db, {} as never, { get: () => false } as never);
  afterAll(() => db.$disconnect());

  beforeEach(async () => {
    await db.syncJob.deleteMany();
    await db.platformLink.deleteMany();
    await db.classPlatformLink.deleteMany();
    await db.rosterClassStudent.deleteMany();
    await db.rosterClassTeacher.deleteMany();
    await db.rosterClass.deleteMany();
    await db.schoolTeacher.deleteMany();
    await db.identity.deleteMany();
    await db.school.deleteMany();
  });

  async function seed(opts: { speakingDefault?: boolean; writingDefault?: boolean } = {}) {
    const n = () => Math.random().toString(36).slice(2, 10);
    const school = await db.school.create({
      data: { name: `S-${n()}`, code: n().slice(0, 6).toUpperCase(), speakingDefault: opts.speakingDefault ?? true, writingDefault: opts.writingDefault ?? true },
    });
    const mk = (role: 'ADMIN' | 'TEACHER' | 'STUDENT', extra = {}) =>
      db.identity.create({ data: { role, account: `${role}-${n()}`, name: role, passwordHash: 'x', schoolId: role === 'STUDENT' ? school.id : null, ...extra } });
    const teacher = await mk('TEACHER', { speakingEnabled: true, writingEnabled: true });
    const student = await mk('STUDENT');
    const cls = await db.rosterClass.create({
      data: {
        schoolId: school.id,
        name: 'Class A',
        createdBy: teacher.id,
        teachers: { create: { teacherId: teacher.id, lead: true } },
        students: { create: { studentId: student.id } },
      },
    });
    return { school, teacher, student, cls };
  }

  it('first push failure keeps the job with backoff, second run succeeds and sets doneAt', async () => {
    const { teacher } = await seed();
    await db.$transaction((tx) => enqueueIdentity(tx, teacher.id));
    const client = new FakeClient();
    client.failNext = 1;
    const t0 = new Date();
    const first = await pusher.runPusher(client, t0);
    expect(first).toEqual({ done: 1, failed: 1 }); // speaking fails, writing succeeds
    const failed = await db.syncJob.findFirstOrThrow({ where: { refId: teacher.id, platform: 'speaking' } });
    expect(failed.attempts).toBe(1);
    expect(failed.doneAt).toBeNull();
    expect(failed.lastError).toContain('platform down');
    expect(failed.nextAttemptAt.getTime()).toBe(t0.getTime() + 2000);

    // not due yet
    expect((await pusher.runPusher(client, new Date(t0.getTime() + 1000))).done).toBe(0);
    const later = new Date(t0.getTime() + 5000);
    await pusher.runPusher(client, later);
    const ok = await db.syncJob.findFirstOrThrow({ where: { refId: teacher.id, platform: 'speaking' } });
    expect(ok.doneAt).not.toBeNull();
    expect(await db.platformLink.findUnique({ where: { identityId_platform: { identityId: teacher.id, platform: 'speaking' } } })).toMatchObject({
      localId: `speaking-${teacher.id.slice(0, 8)}`,
    });
  });

  it('backoff is capped at 300 seconds', async () => {
    const { teacher } = await seed();
    await db.$transaction((tx) => enqueueIdentity(tx, teacher.id));
    await db.syncJob.updateMany({ data: { attempts: 20 } });
    const client = new FakeClient();
    client.failNext = 99;
    const t0 = new Date();
    await pusher.runPusher(client, t0);
    const job = await db.syncJob.findFirstOrThrow({ where: { refId: teacher.id } });
    expect(job.nextAttemptAt.getTime()).toBe(t0.getTime() + 300_000);
  });

  it('class push pushes missing identity links first and sends account-center ids', async () => {
    const { teacher, student, cls } = await seed();
    await db.$transaction((tx) => enqueueClass(tx, cls.id));
    const client = new FakeClient();
    await pusher.runPusher(client, new Date());
    const speaking = client.calls.filter((c) => c.platform === 'speaking');
    expect(speaking.map((c) => c.op)).toEqual(['identity', 'identity', 'class']);
    const classCall = speaking[2];
    expect(classCall?.body).toEqual({
      name: 'Class A',
      schoolName: expect.any(String),
      enabled: true,
      teachers: [{ identityId: teacher.id, lead: true }],
      studentIds: [student.id],
    });
    expect(await db.platformLink.count({ where: { platform: 'speaking' } })).toBe(2);
  });

  it('a failing identity push makes the class job wait and retry', async () => {
    const { cls } = await seed();
    await db.$transaction((tx) => enqueueClass(tx, cls.id));
    const client = new FakeClient();
    client.failNext = 2; // first identity push on each platform
    await pusher.runPusher(client, new Date());
    expect(client.calls.filter((c) => c.op === 'class')).toHaveLength(0);
    const jobs = await db.syncJob.findMany({ where: { kind: 'class' } });
    expect(jobs.every((j) => j.attempts === 1 && !j.doneAt)).toBe(true);
  });

  it('preserves each student school when syncing a mixed-school class', async () => {
    const { student, cls } = await seed();
    const other = await seed();
    await db.identity.update({ where: { id: student.id }, data: { schoolId: other.school.id } });
    await db.$transaction((tx) => enqueueClass(tx, cls.id));
    const client = new FakeClient();
    const result = await pusher.runPusher(client, new Date());
    expect(result.failed).toBe(0);
    const pushes = client.calls.filter(c => c.op === 'class');
    expect(pushes).toHaveLength(2);
    for (const call of pushes) {
      expect(call.body).toMatchObject({ studentIds: [student.id], preserveSchoolFor: [student.id] });
    }
  });

  it('closing speaking on a class sends enabled:false and does not create accounts there', async () => {
    const { cls } = await seed();
    await db.rosterClass.update({ where: { id: cls.id }, data: { speakingOverride: false } });
    await db.$transaction((tx) => enqueueClass(tx, cls.id));
    const client = new FakeClient();
    await pusher.runPusher(client, new Date());
    const speaking = client.calls.filter((c) => c.platform === 'speaking');
    expect(speaking).toHaveLength(1);
    expect(speaking[0]?.body).toMatchObject({ enabled: false, teachers: [], studentIds: [] });
    const writing = client.calls.find((c) => c.platform === 'writing' && c.op === 'class');
    expect(writing?.body).toMatchObject({ enabled: true });
  });

  it('removing access sends enabled:false to an existing link, plus readOnly history for students', async () => {
    const { student, cls } = await seed();
    await db.$transaction((tx) => enqueueIdentity(tx, student.id));
    const client = new FakeClient();
    await pusher.runPusher(client, new Date());
    expect(client.calls.map((c) => (c.body as IdentityPush).enabled)).toEqual([true, true]);

    await db.rosterClassStudent.update({ where: { classId_studentId: { classId: cls.id, studentId: student.id } }, data: { removedAt: new Date() } });
    await db.$transaction((tx) => enqueueIdentity(tx, student.id));
    client.calls = [];
    await pusher.runPusher(client, new Date());
    expect(client.calls).toHaveLength(2);
    for (const call of client.calls) expect(call.body).toMatchObject({ enabled: false, readOnly: true, disabled: false });
  });

  it('closing writing on the class keeps the student read-only on writing (past work stays readable)', async () => {
    const { student, cls } = await seed();
    await db.$transaction((tx) => enqueueIdentity(tx, student.id));
    const client = new FakeClient();
    await pusher.runPusher(client, new Date());
    await db.rosterClass.update({ where: { id: cls.id }, data: { writingOverride: false } });
    await db.$transaction((tx) => enqueueIdentity(tx, student.id));
    client.calls = [];
    await pusher.runPusher(client, new Date());
    const writing = client.calls.find((c) => c.platform === 'writing' && c.op === 'identity');
    expect(writing?.body).toMatchObject({ enabled: false, readOnly: true, disabled: false });
    const speaking = client.calls.find((c) => c.platform === 'speaking' && c.op === 'identity');
    expect(speaking?.body).toMatchObject({ enabled: true, readOnly: false });
  });

  it('history counts only platforms the student had: a class opening writing after the student left adds nothing', async () => {
    const { student, cls } = await seed({ writingDefault: false });
    await db.$transaction((tx) => enqueueIdentity(tx, student.id));
    await pusher.runPusher(new FakeClient(), new Date()); // speaking link only
    await db.rosterClassStudent.update({ where: { classId_studentId: { classId: cls.id, studentId: student.id } }, data: { removedAt: new Date() } });
    await db.rosterClass.update({ where: { id: cls.id }, data: { writingOverride: true } });
    const view = await identityView(db, student.id);
    expect(view).toMatchObject({ enabled: [], readOnly: ['speaking'] });
  });

  it('a student removed from a writing class keeps writing history through the link', async () => {
    const { student, cls } = await seed();
    await db.$transaction((tx) => enqueueIdentity(tx, student.id));
    await pusher.runPusher(new FakeClient(), new Date());
    await db.rosterClassStudent.update({ where: { classId_studentId: { classId: cls.id, studentId: student.id } }, data: { removedAt: new Date() } });
    expect((await identityView(db, student.id))?.readOnly).toEqual(['speaking', 'writing']);
  });

  it('a disabled student with history is never pushed read-only', async () => {
    const { student, cls } = await seed();
    await db.$transaction((tx) => enqueueIdentity(tx, student.id));
    await pusher.runPusher(new FakeClient(), new Date());
    await db.rosterClass.update({ where: { id: cls.id }, data: { writingOverride: false } });
    await db.identity.update({ where: { id: student.id }, data: { disabledAt: new Date() } });
    const body = await pusher.buildIdentityPush(db, 'writing', student.id);
    expect(body).toMatchObject({ enabled: false, readOnly: false, disabled: true });
    const speaking = await pusher.buildIdentityPush(db, 'speaking', student.id);
    expect(speaking).toMatchObject({ enabled: false, readOnly: false, disabled: true });
  });

  it('a successful class push stores the platform class id', async () => {
    const { cls } = await seed();
    await db.$transaction((tx) => enqueueClass(tx, cls.id));
    await pusher.runPusher(new FakeClient(), new Date());
    const links = await db.classPlatformLink.findMany({ where: { classId: cls.id }, orderBy: { platform: 'asc' } });
    expect(links.map((l) => [l.platform, l.localId])).toEqual([
      ['speaking', `speaking-${cls.id.slice(0, 8)}`],
      ['writing', `writing-${cls.id.slice(0, 8)}`],
    ]);
  });

  it('a class push answered with localId null (closed class the platform never had) completes and stores nothing', async () => {
    const { cls } = await seed({ writingDefault: false });
    await db.$transaction((tx) => enqueueClass(tx, cls.id));
    const client = new FakeClient();
    client.nullClassOn = 'writing';
    const result = await pusher.runPusher(client, new Date());
    expect(result.failed).toBe(0);
    expect(await db.syncJob.count({ where: { kind: 'class', doneAt: null } })).toBe(0);
    expect((await db.classPlatformLink.findMany({ where: { classId: cls.id } })).map((l) => l.platform)).toEqual(['speaking']);
  });

  it('coalesces pending jobs instead of inserting duplicates', async () => {
    const { teacher, cls } = await seed();
    await db.$transaction(async (tx) => {
      await enqueueIdentity(tx, teacher.id);
      await enqueueIdentity(tx, teacher.id);
      await enqueueClass(tx, cls.id);
      await enqueueClass(tx, cls.id);
    });
    expect(await db.syncJob.count()).toBe(4);
    await pusher.runPusher(new FakeClient(), new Date());
    await db.$transaction((tx) => enqueueIdentity(tx, teacher.id));
    expect(await db.syncJob.count({ where: { doneAt: null } })).toBe(2); // done jobs do not coalesce
  });

  it('resync enqueues every identity and class', async () => {
    await seed();
    const counts = await db.$transaction((tx) => enqueueAll(tx));
    expect(counts).toEqual({ identities: 2, classes: 1 });
    // 2 identities x 2 platforms + 1 class x 2 platforms
    expect(await db.syncJob.count({ where: { doneAt: null } })).toBe(6);
  });
});
