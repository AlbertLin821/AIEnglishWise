import 'reflect-metadata';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthModule } from '../auth/auth.module';
import { configureApp } from '../configure-app';
import { ExamsController } from '../exams/exams.controller';
import { ExamsService } from '../exams/exams.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import { StudentsController } from '../students/students.controller';
import { StudentsService } from '../students/students.service';
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from './identity-token';
import { IdentityModule } from './identity.module';

/**
 * Runs against a dedicated PostgreSQL database (never the dev `writing` DB):
 *   WRITING_SYNC_TEST_DATABASE_URL=postgresql://.../writing_synctest
 * Skipped when the variable is unset.
 */
const DATABASE = process.env.WRITING_SYNC_TEST_DATABASE_URL;
const suite = DATABASE ? describe : describe.skip;

suite('writing internal roster pushes (PostgreSQL)', () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const internalKey = randomBytes(24).toString('hex');
  const tag = `t7${Date.now().toString(36)}`;
  const jwt = new JwtService();
  let app: INestApplication;
  let db: PrismaService;
  const examIds: number[] = [];

  const put = (path: string, body: unknown, key: string | null = internalKey) => {
    const call = request(app.getHttpServer()).put(`/api/internal/roster/${path}`).send(body as object);
    return key === null ? call : call.set('x-accounts-internal-key', key);
  };
  const identity = (role: 'ADMIN' | 'TEACHER' | 'STUDENT', account: string, patch: Record<string, unknown> = {}) =>
    ({ role, account, name: `${tag} ${account}`, authVersion: 0, enabled: true, readOnly: false, disabled: false, ...patch });
  const token = (sub: string, role: 'ADMIN' | 'TEACHER' | 'STUDENT' = 'STUDENT', av = 0) =>
    jwt.sign({ sub, role, av, platforms: ['writing'], name: 'Probe' }, { algorithm: 'RS256', privateKey: keys.privateKey, expiresIn: 300, issuer: TOKEN_ISSUER, audience: TOKEN_AUDIENCE });

  beforeAll(async () => {
    const url = new URL(DATABASE!);
    if (url.pathname !== '/writing_synctest') throw new Error('Use the dedicated writing_synctest database');
    process.env.DB_URL = process.env.DATABASE_URL = process.env.DIRECT_URL = DATABASE;
    process.env.ACCOUNTS_JWT_PUBLIC_KEY = keys.publicKey.replace(/\n/g, '\\n');
    process.env.ACCOUNTS_INTERNAL_KEY = internalKey;
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PrismaModule, AuthModule, IdentityModule],
      controllers: [ExamsController, StudentsController],
      providers: [ExamsService, StudentsService, { provide: ScoringService, useValue: { scoreSubmittedSession: async () => undefined, getWritingQueueSessionState: () => ({ state: 'idle', position: null, total: 0 }) } }],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(PrismaService);
  });

  afterAll(async () => {
    if (db) {
      await db.examSession.deleteMany({ where: { examId: { in: examIds } } });
      await db.exam.deleteMany({ where: { id: { in: examIds } } });
      await db.class.deleteMany({ where: { name: { startsWith: tag } } });
      await db.student.deleteMany({ where: { name: { startsWith: tag } } });
      await db.teacher.deleteMany({ where: { name: { startsWith: tag } } });
    }
    await app?.close();
  });

  it('rejects pushes without the internal key or with a wrong key', async () => {
    await put(`identities/${randomUUID()}`, identity('STUDENT', `${tag}-K0`), null).expect(401);
    await put(`identities/${randomUUID()}`, identity('STUDENT', `${tag}-K0`), 'wrong').expect(401);
  });

  it('creates a student from an identity push and is idempotent', async () => {
    const id = randomUUID();
    const account = `${tag}-S1`;
    const first = await put(`identities/${id}`, identity('STUDENT', account, { authVersion: 2 })).expect(200);
    const again = await put(`identities/${id}`, identity('STUDENT', account, { authVersion: 2 })).expect(200);
    expect(again.body.localId).toBe(first.body.localId);
    const row = await db.student.findUniqueOrThrow({ where: { identityId: id } });
    expect(String(row.id)).toBe(first.body.localId);
    expect(row).toMatchObject({ studentId: account, accountKey: account, identityAuthVersion: 2, platformEnabled: true, platformReadOnly: false });
    expect(await db.student.count({ where: { accountKey: account } })).toBe(1);
  });

  it('refuses a student account already held by an unlinked row unless ?link names it', async () => {
    const account = `${tag}-S2`;
    const legacy = await db.student.create({ data: { studentId: account, accountKey: account, name: `${tag} legacy` } });
    const id = randomUUID();
    const refused = await put(`identities/${id}`, identity('STUDENT', account)).expect(409);
    expect(refused.body.code).toBe('EMAIL_IN_USE');
    const linked = await put(`identities/${id}?link=${legacy.id}`, identity('STUDENT', account)).expect(200);
    expect(linked.body.localId).toBe(String(legacy.id));
    expect((await db.student.findUniqueOrThrow({ where: { id: legacy.id } })).identityId).toBe(id);
  });

  it('maps staff roles: ADMIN to admin, TEACHER to teacher, and keeps an existing viewer', async () => {
    const admin = randomUUID();
    await put(`identities/${admin}`, identity('ADMIN', `${tag}-a@school.example`)).expect(200);
    expect((await db.teacher.findUniqueOrThrow({ where: { identityId: admin } })).role).toBe('admin');
    const staff = randomUUID();
    await put(`identities/${staff}`, identity('TEACHER', `${tag.toUpperCase()}-T@School.example`)).expect(200);
    const row = await db.teacher.findUniqueOrThrow({ where: { identityId: staff } });
    expect(row).toMatchObject({ role: 'teacher', email: `${tag}-t@school.example` });
    await db.teacher.update({ where: { id: row.id }, data: { role: 'viewer' } });
    await put(`identities/${staff}`, identity('TEACHER', `${tag}-t@school.example`, { name: `${tag} renamed` })).expect(200);
    expect(await db.teacher.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ role: 'viewer', name: `${tag} renamed` });
  });

  it('preserves a legacy student number until an explicit account change', async () => {
    const id = randomUUID();
    const account = `${tag}-legacy`;
    const original = await db.student.create({ data: { studentId: '002', accountKey: account, identityId: id, name: `${tag} Legacy` } });
    await put(`identities/${id}`, identity('STUDENT', account, { authVersion: 1 })).expect(200);
    expect(await db.student.findUniqueOrThrow({ where: { id: original.id } })).toMatchObject({ studentId: '002', identityAuthVersion: 1 });
    const changed = `${tag}-changed`;
    await put(`identities/${id}`, identity('STUDENT', changed, { authVersion: 2 })).expect(200);
    expect(await db.student.findUniqueOrThrow({ where: { id: original.id } })).toMatchObject({ studentId: changed, accountKey: changed });
  });

  it('keeps the row when an identity is disabled, and marks read-only when the platform is closed for all classes', async () => {
    const id = randomUUID();
    await put(`identities/${id}`, identity('STUDENT', `${tag}-S3`)).expect(200);
    await put(`identities/${id}`, identity('STUDENT', `${tag}-S3`, { enabled: false, readOnly: true })).expect(200);
    expect(await db.student.findUniqueOrThrow({ where: { identityId: id } })).toMatchObject({ platformEnabled: false, platformReadOnly: true, deletedAt: null });
    await put(`identities/${id}`, identity('STUDENT', `${tag}-S3`, { disabled: true, readOnly: true, authVersion: 1 })).expect(200);
    expect(await db.student.findUniqueOrThrow({ where: { identityId: id } })).toMatchObject({ platformEnabled: false, platformReadOnly: false, identityAuthVersion: 1, deletedAt: null });
  });

  describe('class pushes', () => {
    const lead = randomUUID(), co = randomUUID(), alice = randomUUID(), bob = randomUUID(), rosterClass = randomUUID();
    const classBody = (patch: Record<string, unknown> = {}) => ({
      name: `${tag} 一年一班`, schoolName: `${tag} 高中`, enabled: true,
      teachers: [{ identityId: lead, lead: true }, { identityId: co, lead: false }],
      studentIds: [alice, bob], ...patch,
    });
    let classId: number, aliceId: number, bobId: number, leadId: number;

    beforeAll(async () => {
      if (!app) return;
      await put(`identities/${lead}`, identity('TEACHER', `${tag}-lead@school.example`)).expect(200);
      await put(`identities/${co}`, identity('TEACHER', `${tag}-co@school.example`)).expect(200);
      aliceId = Number((await put(`identities/${alice}`, identity('STUDENT', `${tag}-A1`)).expect(200)).body.localId);
      bobId = Number((await put(`identities/${bob}`, identity('STUDENT', `${tag}-B1`)).expect(200)).body.localId);
      leadId = (await db.teacher.findUniqueOrThrow({ where: { identityId: lead } })).id;
    });

    it('returns 409 UNKNOWN_IDENTITY for identities that were never pushed', async () => {
      const response = await put(`classes/${randomUUID()}`, classBody({ studentIds: [randomUUID()] })).expect(409);
      expect(response.body.code).toBe('UNKNOWN_IDENTITY');
    });

    it('returns 422 CLASS_WITHOUT_TEACHER for a new class without teachers', async () => {
      const response = await put(`classes/${randomUUID()}`, classBody({ teachers: [] })).expect(422);
      expect(response.body.code).toBe('CLASS_WITHOUT_TEACHER');
    });

    it('a closed class this platform never had is a no-op with localId null, even without teachers', async () => {
      const never = randomUUID();
      const response = await put(`classes/${never}`, classBody({ enabled: false, teachers: [], studentIds: [] })).expect(200);
      expect(response.body).toEqual({ localId: null });
      expect(await db.class.count({ where: { rosterClassId: never } })).toBe(0);
    });

    it('creates the class with owner, co-teacher and students, and a repeated push changes nothing', async () => {
      const first = await put(`classes/${rosterClass}`, classBody()).expect(200);
      classId = Number(first.body.localId);
      const again = await put(`classes/${rosterClass}`, classBody()).expect(200);
      expect(again.body.localId).toBe(first.body.localId);
      const row = await db.class.findUniqueOrThrow({ where: { id: classId }, include: { teachers: { orderBy: { role: 'asc' } }, students: true } });
      expect(row).toMatchObject({ rosterClassId: rosterClass, createdBy: leadId, platformEnabled: true, deletedAt: null });
      expect(row.teachers.map((t) => t.role).sort()).toEqual(['member', 'owner']);
      expect(row.teachers.find((t) => t.role === 'owner')?.teacherId).toBe(leadId);
      expect(row.students.map((s) => s.studentId).sort()).toEqual([aliceId, bobId].sort());
      expect(row.students.every((s) => s.removedAt === null)).toBe(true);
      expect((await db.student.findUniqueOrThrow({ where: { id: aliceId } })).schoolName).toBe(`${tag} 高中`);
    });

    it('keeps the school for a student in a mixed-school class', async () => {
      await put(`classes/${rosterClass}`, classBody({ schoolName: 'Unclassified', preserveSchoolFor: [alice] })).expect(200);
      expect((await db.student.findUniqueOrThrow({ where: { id: aliceId } })).schoolName).toBe(`${tag} 高中`);
      expect((await db.student.findUniqueOrThrow({ where: { id: bobId } })).schoolName).toBe('Unclassified');
      await put(`classes/${rosterClass}`, classBody()).expect(200);
    });

    it('a push removing a student closes that student\'s open work in the class only', async () => {
      const exam = await db.exam.create({ data: { title: `${tag} open`, createdBy: leadId, kind: 'practice', status: 'published', timeLimit: 0, startTime: new Date(0), endTime: new Date(0), examClasses: { create: { classId } } } });
      examIds.push(exam.id);
      const bobRun = await db.examSession.create({ data: { studentId: bobId, examId: exam.id, classId, status: 'in_progress', startedAt: new Date() } });
      const aliceRun = await db.examSession.create({ data: { studentId: aliceId, examId: exam.id, classId, status: 'in_progress', startedAt: new Date() } });
      await put(`classes/${rosterClass}`, classBody({ studentIds: [alice] })).expect(200);
      expect((await db.studentClass.findUniqueOrThrow({ where: { studentId_classId: { studentId: bobId, classId } } })).removedAt).not.toBeNull();
      expect(await db.examSession.findUniqueOrThrow({ where: { id: bobRun.id } })).toMatchObject({ status: 'cancelled', resultFlag: 'class_access_removed' });
      expect((await db.examSession.findUniqueOrThrow({ where: { id: aliceRun.id } })).status).toBe('in_progress');
      await put(`classes/${rosterClass}`, classBody()).expect(200);
      expect((await db.studentClass.findUniqueOrThrow({ where: { studentId_classId: { studentId: bobId, classId } } })).removedAt).toBeNull();
    });

    it('closing the platform closes open work, refuses a new start with 403, and keeps past results readable', async () => {
      const past = await db.exam.create({ data: { title: `${tag} past`, createdBy: leadId, kind: 'practice', status: 'published', timeLimit: 0, startTime: new Date(0), endTime: new Date(0), examClasses: { create: { classId } } } });
      const fresh = await db.exam.create({ data: { title: `${tag} fresh`, createdBy: leadId, kind: 'practice', status: 'published', timeLimit: 0, startTime: new Date(0), endTime: new Date(0), examClasses: { create: { classId } }, questions: { create: { type: 'essay_writing', content: 'Describe a place.', orderNum: 1 } } } });
      examIds.push(past.id, fresh.id);
      const graded = await db.examSession.create({ data: { studentId: aliceId, examId: past.id, classId, status: 'graded', startedAt: new Date(), submittedAt: new Date() } });
      const open = (await db.examSession.findFirstOrThrow({ where: { studentId: aliceId, classId, status: 'in_progress' } })).id;

      await put(`classes/${rosterClass}`, classBody({ enabled: false })).expect(200);
      expect((await db.class.findUniqueOrThrow({ where: { id: classId } })).platformEnabled).toBe(false);
      expect(await db.examSession.findUniqueOrThrow({ where: { id: open } })).toMatchObject({ status: 'cancelled', resultFlag: 'class_platform_closed' });

      const studentToken = token(alice);
      const refused = await request(app.getHttpServer()).post(`/api/exams/${fresh.id}/practice/start`).set('Authorization', `Bearer ${studentToken}`).send({ classId }).expect(403);
      expect(refused.body.code).toBe('CLASS_PLATFORM_CLOSED');
      expect(await db.examSession.count({ where: { examId: fresh.id } })).toBe(0);

      const result = await request(app.getHttpServer()).get(`/api/students/${aliceId}/exams/${past.id}/result`).set('Authorization', `Bearer ${studentToken}`).expect(200);
      expect(JSON.stringify(result.body)).toContain(String(graded.id));

      await put(`classes/${rosterClass}`, classBody({ enabled: true })).expect(200);
      await request(app.getHttpServer()).post(`/api/exams/${fresh.id}/practice/start`).set('Authorization', `Bearer ${studentToken}`).send({ classId }).expect(201);
    });

    it('refuses assigning a new exam to a closed class with 403', async () => {
      await put(`classes/${rosterClass}`, classBody({ enabled: false })).expect(200);
      const response = await request(app.getHttpServer()).post('/api/exams').set('Authorization', `Bearer ${token(lead, 'TEACHER')}`)
        .send({ title: `${tag} new`, classIds: [classId], kind: 'practice', timeLimit: 0, startTime: new Date().toISOString(), endTime: new Date(Date.now() + 3600_000).toISOString() }).expect(403);
      expect(response.body.code).toBe('CLASS_PLATFORM_CLOSED');
    });

    it('publishing to one open and one closed class reaches only the open class, and refuses when all are closed', async () => {
      const rosterOpen = randomUUID();
      await put(`classes/${rosterClass}`, classBody({ enabled: false })).expect(200);
      const openClassId = Number((await put(`classes/${rosterOpen}`, classBody({ name: `${tag} 二年一班`, studentIds: [bob] })).expect(200)).body.localId);
      const exam = await db.exam.create({ data: { title: `${tag} mixed`, createdBy: leadId, kind: 'practice', status: 'draft', timeLimit: 0, startTime: new Date(0), endTime: new Date(0), examClasses: { create: [{ classId }, { classId: openClassId }] }, questions: { create: { type: 'essay_writing', content: 'Describe a friend.', orderNum: 1 } } } });
      examIds.push(exam.id);
      const teacherToken = token(lead, 'TEACHER');

      await request(app.getHttpServer()).post(`/api/exams/${exam.id}/publish`).set('Authorization', `Bearer ${teacherToken}`).expect(201);
      const version = await db.examPublicationVersion.findFirstOrThrow({ where: { examId: exam.id }, orderBy: { version: 'desc' } });
      expect(version.classIds).toEqual([openClassId]);

      // Reopening the class later does not hand it a version published while it was closed.
      await put(`classes/${rosterClass}`, classBody({ enabled: true })).expect(200);
      const refused = await request(app.getHttpServer()).post(`/api/exams/${exam.id}/practice/start`).set('Authorization', `Bearer ${token(alice)}`).send({ classId }).expect(403);
      expect(refused.body.code).toBe('CLASS_PLATFORM_CLOSED');
      await request(app.getHttpServer()).post(`/api/exams/${exam.id}/practice/start`).set('Authorization', `Bearer ${token(bob)}`).send({ classId: openClassId }).expect(201);

      await put(`classes/${rosterClass}`, classBody({ enabled: false })).expect(200);
      await put(`classes/${rosterOpen}`, classBody({ name: `${tag} 二年一班`, studentIds: [bob], enabled: false })).expect(200);
      const allClosed = await request(app.getHttpServer()).post(`/api/exams/${exam.id}/publish`).set('Authorization', `Bearer ${teacherToken}`).expect(403);
      expect(allClosed.body.code).toBe('CLASS_PLATFORM_CLOSED');
    });

    it('disabling a student identity cancels that student\'s open runs and keeps finished ones', async () => {
      const carol = randomUUID();
      const account = `${tag}-C1`;
      const carolId = Number((await put(`identities/${carol}`, identity('STUDENT', account)).expect(200)).body.localId);
      const exam = await db.exam.create({ data: { title: `${tag} disable`, createdBy: leadId, kind: 'practice', status: 'published', timeLimit: 0, startTime: new Date(0), endTime: new Date(0), examClasses: { create: { classId } } } });
      examIds.push(exam.id);
      const open = await db.examSession.create({ data: { studentId: carolId, examId: exam.id, classId, status: 'in_progress', startedAt: new Date() } });
      const done = await db.examSession.create({ data: { studentId: carolId, examId: exam.id, classId, attemptNo: 2, status: 'graded', startedAt: new Date(), submittedAt: new Date() } });

      await put(`identities/${carol}`, identity('STUDENT', account, { disabled: true, authVersion: 1 })).expect(200);
      expect(await db.examSession.findUniqueOrThrow({ where: { id: open.id } })).toMatchObject({ status: 'cancelled', resultFlag: 'identity_disabled' });
      expect((await db.examSession.findUniqueOrThrow({ where: { id: done.id } })).status).toBe('graded');
      expect((await db.student.findUniqueOrThrow({ where: { id: carolId } })).deletedAt).toBeNull();
    });
  });
});
