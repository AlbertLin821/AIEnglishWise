import { randomBytes as newPasswordBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as bcrypt from 'bcryptjs';
import { AuthModule } from '../src/auth/auth.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StudentsService } from '../src/students/students.service';
import { StudentsController } from '../src/students/students.controller';
import { ClassesService } from '../src/classes/classes.service';
import { ClassesController } from '../src/classes/classes.controller';
import { ScoringService } from '../src/scoring/scoring.service';
import { configureApp } from '../src/configure-app';
const { deleteWritingFixtures } = require('../../scripts/test-fixture-cleanup.cjs');

describe('Student retirement and preserved learning history', () => {
  let app: INestApplication;
  let db: PrismaService;
  let classes: ClassesService;
  let students: StudentsService;
  let teacher: { id: number; role: string };
  let outsider: { id: number; role: string };
  let classroom: { id: number };
  let otherClass: { id: number };
  let teacherToken: string;
  let outsiderToken: string;
  const tag = `history-qa-${Date.now()}`;
  const studentIds: number[] = [];
  const classIds: number[] = [];
  const examIds: number[] = [];
  const teacherIds: number[] = [];

  beforeAll(async () => {
    const database = process.env.AUTH_TEST_DATABASE_URL;
    if (!database) throw new Error('AUTH_TEST_DATABASE_URL is required');
    const url = new URL(database);
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.includes('auth_test')) throw new Error('An isolated database is required');
    process.env.DB_URL = process.env.DATABASE_URL = process.env.DIRECT_URL = database;
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule],
      providers: [StudentsService, ClassesService, { provide: ScoringService, useValue: {} }],
      controllers: [StudentsController, ClassesController],
    }).compile();
    app = module.createNestApplication(); configureApp(app); await app.init();
    db = app.get(PrismaService); classes = app.get(ClassesService); students = app.get(StudentsService);
    const passwordHash = await bcrypt.hash('Teacher123!', 4);
    for (let index = 0; index < 2; index++) {
      const row = await db.teacher.create({ data: { email: `${tag}-${index}@example.com`, name: tag, role: 'teacher', passwordHash } });
      teacherIds.push(row.id);
      const token = (await request(app.getHttpServer()).post('/api/auth/login').send({ email: row.email, password: 'Teacher123!' }).expect(201)).body.accessToken;
      if (!index) { teacher = row; teacherToken = token; } else { outsider = row; outsiderToken = token; }
    }
    classroom = await classes.create({ name: `${tag}-class` }, teacher.id); classIds.push(classroom.id);
    otherClass = await classes.create({ name: `${tag}-other` }, outsider.id); classIds.push(otherClass.id);
  });

  async function fixture(classId = classroom.id) {
    const initialPassword = newPasswordBytes(18).toString('base64url');
    const student = await students.create({ initialPassword, studentId: `${tag}-${studentIds.length}`, name: 'History student', schoolName: 'QA school', classId }, classId === otherClass.id ? outsider : teacher);
    studentIds.push(student.id);
    const exam = await db.exam.create({ data: { title: tag, timeLimit: 10, startTime: new Date(), endTime: new Date(Date.now() + 60_000), createdBy: teacher.id, examClasses: { create: { classId } }, questions: { create: { content: 'Write a sentence.', type: 'essay', orderNum: 1 } } }, include: { questions: true } });
    examIds.push(exam.id);
    const session = await db.examSession.create({ data: { studentId: student.id, examId: exam.id, status: 'graded', answers: { create: { questionId: exam.questions[0].id, content: 'A preserved answer.', aiScore: 85 } }, writingSnapshots: { create: { questionId: exam.questions[0].id, content: 'A preserved draft.' } } } });
    return { student, exam, session, initialPassword };
  }

  afterAll(async () => {
    if (db) {
      await deleteWritingFixtures(db, examIds);
      await db.studentPasswordResetRequest.deleteMany({ where: { studentId: { in: studentIds } } });
      await db.student.deleteMany({ where: { id: { in: studentIds } } });
      await db.class.deleteMany({ where: { id: { in: classIds } } });
      await db.teacher.deleteMany({ where: { id: { in: teacherIds } } });
    }
    await app?.close();
  });

  it('allows teacher student creation only in their own class', async () => {
    await request(app.getHttpServer()).post('/api/students').set('Authorization', `Bearer ${teacherToken}`).send({ studentId: `${tag}-forbidden`, name: 'No', schoolName: 'QA', classId: otherClass.id }).expect(403);
    const initialPassword = newPasswordBytes(18).toString('base64url');
    const result = await request(app.getHttpServer()).post('/api/students').set('Authorization', `Bearer ${teacherToken}`).send({ initialPassword, studentId: `${tag}-http`, name: 'Yes', schoolName: 'QA', classId: classroom.id }).expect(201);
    studentIds.push(result.body.id);
    expect(result.body.passwordHash).toBeUndefined();
    await request(app.getHttpServer()).post('/api/auth/student/verify').send({ studentId: `${tag}-http`, password: initialPassword }).expect(201);
  });
  it('prevents other teachers from deleting a known student or changing its profile', async () => {
    const { student } = await fixture();
    await request(app.getHttpServer()).delete(`/api/students/${student.id}?classId=${classroom.id}`).set('Authorization', `Bearer ${outsiderToken}`).expect(403);
    await request(app.getHttpServer()).put(`/api/students/${student.id}`).set('Authorization', `Bearer ${outsiderToken}`).send({ name: 'Changed' }).expect(403);
  });
  it('purges login credentials while retaining grades, answers, versions, and teacher history access', async () => {
    const { student, exam, session, initialPassword } = await fixture();
    const versionsBefore = await db.writingSnapshot.findMany({ where: { sessionId: session.id }, orderBy: { id: 'asc' } });
    expect(versionsBefore.some(row => row.serverRecorded && row.content === 'A preserved answer.')).toBe(true);
    const token = (await request(app.getHttpServer()).post('/api/auth/student/verify').send({ studentId: student.studentId, password: initialPassword }).expect(201)).body.accessToken;
    await request(app.getHttpServer()).post('/api/auth/student/request-reset').send({ studentId: student.studentId }).expect(201);
    const deleted = await request(app.getHttpServer()).delete(`/api/students/${student.id}?classId=${classroom.id}`).set('Authorization', `Bearer ${teacherToken}`).expect(200);
    expect(deleted.body.historyRetained).toBe(true);
    const record = await db.student.findUniqueOrThrow({ where: { id: student.id }, omit: { passwordHash: false } });
    expect(record.deletedAt).not.toBeNull(); expect(record.passwordHash).toBeNull(); expect(record.accountKey).toBeNull();
    expect(await db.answer.count({ where: { sessionId: session.id } })).toBe(1);
    expect(await db.writingSnapshot.findMany({ where: { sessionId: session.id }, orderBy: { id: 'asc' } })).toEqual(versionsBefore);
    expect(await db.studentPasswordResetRequest.count({ where: { studentId: student.id, status: 'pending' } })).toBe(0);
    const history = await request(app.getHttpServer()).get(`/api/students/${student.id}/exams/${exam.id}/history`).set('Authorization', `Bearer ${teacherToken}`).expect(200);
    expect(history.body.answers[0].content).toBe('A preserved answer.');
    await request(app.getHttpServer()).get(`/api/students/${student.id}/exams`).set('Authorization', `Bearer ${token}`).expect(401);
    await request(app.getHttpServer()).post('/api/auth/student/verify').send({ studentId: student.studentId, password: initialPassword }).expect(401);
    expect((await students.findByClass(classroom.id, teacher)).some((row: any) => row.id === student.id)).toBe(false);
  });
  it('reuses a deleted student number for a new identity without inheriting old history', async () => {
    const { student } = await fixture();
    await students.delete(student.id, teacher, classroom.id);
    const replacement = await students.create({ initialPassword: newPasswordBytes(18).toString('base64url'), studentId: student.studentId, name: 'New identity', schoolName: 'QA', classId: classroom.id }, teacher);
    studentIds.push(replacement.id);
    expect(replacement.id).not.toBe(student.id);
    expect(await db.examSession.count({ where: { studentId: replacement.id } })).toBe(0);
  });
  it('keeps a multi-class account active when only one class membership is removed', async () => {
    const { student, initialPassword } = await fixture();
    await db.studentClass.create({ data: { studentId: student.id, classId: otherClass.id } });
    const result = await students.delete(student.id, teacher, classroom.id);
    expect(result.deletedStudent).toBe(false);
    const response = await request(app.getHttpServer()).post('/api/auth/student/verify').send({ studentId: student.studentId, password: initialPassword }).expect(201);
    expect(response.body.student.classIds).toEqual([otherClass.id]);
    await request(app.getHttpServer()).post('/api/auth/student/request-reset').send({ studentId: student.studentId }).expect(201);
    const pending = await db.studentPasswordResetRequest.findFirstOrThrow({ where: { studentId: student.id, status: 'pending' } });
    await request(app.getHttpServer()).post(`/api/auth/student/reset-requests/${pending.id}/resolve`).set('Authorization', `Bearer ${teacherToken}`).send({newPassword: newPasswordBytes(18).toString('base64url')}).expect(403);
  });
  it('enforces a database restriction against accidentally cascading student histories', async () => {
    const { student } = await fixture();
    await expect(db.student.delete({ where: { id: student.id } })).rejects.toMatchObject({ code: 'P2003' });
  });
  it('deletes an active class without deleting student accounts or learning history', async () => {
    const extra = await classes.create({ name: `${tag}-retired` }, teacher.id); classIds.push(extra.id);
    const { student, session } = await fixture(extra.id);
    await request(app.getHttpServer()).delete(`/api/classes/${extra.id}`).set('Authorization', `Bearer ${outsiderToken}`).expect(403);
    const response = await request(app.getHttpServer()).delete(`/api/classes/${extra.id}`).set('Authorization', `Bearer ${teacherToken}`).expect(200);
    expect(response.body.historyRetained).toBe(true); expect(response.body.deletedStudentCount).toBe(0);
    expect((await classes.findAll(teacher)).some((row: any) => row.id === extra.id)).toBe(false);
    expect((await classes.findOptions(teacher, true)).some(row => row.id === extra.id && !!row.deletedAt)).toBe(true);
    expect((await classes.findOptions(outsider, true)).some(row => row.id === extra.id)).toBe(false);
    expect(await db.examSession.findUnique({ where: { id: session.id } })).not.toBeNull();
    expect((await db.student.findUniqueOrThrow({ where: { id: student.id } })).deletedAt).toBeNull();
    await request(app.getHttpServer()).put(`/api/classes/${extra.id}`).set('Authorization', `Bearer ${teacherToken}`).send({ name: 'Restore' }).expect(404);
  });
});
