import { randomBytes as newPasswordBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as bcrypt from 'bcryptjs';
import { AuthModule } from '../src/auth/auth.module';
import { AuthService } from '../src/auth/auth.service';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/configure-app';

describe('Writing account security (isolated PostgreSQL)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let auth: AuthService;
  let student: { id: number; studentId: string };
  let teacher: { id: number; email: string };
  let adminToken: string;
  let teacherToken: string;
  let outsiderToken: string;
  let currentPassword = newPasswordBytes(18).toString('base64url');
  const resetPassword = newPasswordBytes(18).toString('base64url');
  let sentCode: string;
  const tag = `auth-qa-${Date.now()}`;
  const teacherIds: number[] = [];
  const classIds: number[] = [];

  const post = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).post(`/api/auth/${path}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const login = async () => (await post('student/verify').send({ studentId: student.studentId, password: currentPassword }).expect(201)).body.accessToken;

  beforeAll(async () => {
    const database = process.env.AUTH_TEST_DATABASE_URL;
    if (!database) throw new Error('AUTH_TEST_DATABASE_URL must identify an isolated local test database');
    const url = new URL(database);
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.includes('auth_test')) throw new Error('Refusing a non-isolated database');
    process.env.DB_URL = process.env.DATABASE_URL = process.env.DIRECT_URL = database;
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(PrismaService);
    auth = app.get(AuthService);
    jest.spyOn(auth as any, 'sendPasswordResetEmail').mockImplementation(async (_email, _name, code) => { sentCode = code as string; });
    const passwordHash = await bcrypt.hash('Teacher123!', 4);
    for (const [index, role] of ['teacher', 'admin', 'teacher'].entries()) {
      const row = await db.teacher.create({ data: { email: `${tag}-${index}@example.com`, name: `${tag}-${index}`, role, passwordHash } });
      teacherIds.push(row.id);
      const token = (await post('login').send({ email: row.email, password: 'Teacher123!' }).expect(201)).body.accessToken;
      if (index === 0) { teacher = row; teacherToken = token; }
      else if (index === 1) adminToken = token;
      else outsiderToken = token;
    }
    const classroom = await db.class.create({ data: { name: tag, createdBy: teacher.id, teachers: { create: { teacherId: teacher.id, role: 'owner' } } } });
    classIds.push(classroom.id);
    student = await db.student.create({ data: { studentId: tag, accountKey: tag, name: 'Auth test student', passwordHash: await bcrypt.hash(currentPassword, 4), classes: { create: { classId: classroom.id } } } });
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    if (db) {
      if (student) { await db.studentPasswordResetRequest.deleteMany({ where: { studentId: student.id } }); await db.student.delete({ where: { id: student.id } }); }
      await db.class.deleteMany({ where: { id: { in: classIds } } });
      await db.teacher.deleteMany({ where: { id: { in: teacherIds } } });
    }
    await app?.close();
  });

  it('rejects ID-only login at the HTTP validation boundary', async () => {
    await post('student/verify').send({ studentId: student.studentId }).expect(400);
  });
  it('rejects incorrect and unknown credentials with the same message', async () => {
    const wrong = await post('student/verify').send({ studentId: student.studentId, password: 'wrong' }).expect(401);
    const unknown = await post('student/verify').send({ studentId: `${tag}-missing`, password: 'wrong' }).expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });
  it('does not expose a password hash in login or default Prisma student reads', async () => {
    const result = await post('student/verify').send({ studentId: student.studentId, password: currentPassword }).expect(201);
    expect(result.body.student.passwordHash).toBeUndefined();
    expect(await db.student.findUnique({ where: { id: student.id } })).not.toHaveProperty('passwordHash');
    expect(result.body.accessToken).toBeTruthy();
  });
  it('returns an indistinguishable reset acknowledgement for an unknown ID', async () => {
    const known = await post('student/request-reset').send({ studentId: student.studentId }).expect(201);
    const unknown = await post('student/request-reset').send({ studentId: `${tag}-missing` }).expect(201);
    expect(known.body).toEqual(unknown.body);
  });
  it('coalesces concurrent reset requests into one pending request', async () => {
    await Promise.all(Array.from({ length: 4 }, () => post('student/request-reset').send({ studentId: student.studentId }).expect(201)));
    expect(await db.studentPasswordResetRequest.count({ where: { studentId: student.id, status: 'pending' } })).toBe(1);
  });
  it('shows requests to the assigned teacher and admin, not other teachers or students', async () => {
    const path = '/api/auth/student/reset-requests';
    for (const token of [teacherToken, adminToken]) {
      const response = await request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`).expect(200);
      expect(response.body.some((row: any) => row.student.studentId === student.studentId)).toBe(true);
      expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    }
    const outsider = await request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${outsiderToken}`).expect(200);
    expect(outsider.body).toEqual([]);
    await request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${await login()}`).expect(403);
  });
  it('denies a cross-class reset even if the request ID is known', async () => {
    const row = await db.studentPasswordResetRequest.findFirstOrThrow({ where: { studentId: student.id, status: 'pending' } });
    await post(`student/reset-requests/${row.id}/resolve`, outsiderToken).send({newPassword: newPasswordBytes(18).toString('base64url')}).expect(403);
  });
  it('allows only one concurrent handler and revokes the old student token', async () => {
    const oldToken = await login();
    const row = await db.studentPasswordResetRequest.findFirstOrThrow({ where: { studentId: student.id, status: 'pending' } });
    const results = await Promise.all([teacherToken, adminToken].map(token => post(`student/reset-requests/${row.id}/resolve`, token).send({ newPassword: resetPassword })));
    expect(results.map(row => row.status).sort()).toEqual([201, 409]);
    await post('student/change-password', oldToken).send({ currentPassword, newPassword: 'ShouldNotWork1!' }).expect(401);
    const stored = await db.student.findUniqueOrThrow({ where: { id: student.id }, omit: { passwordHash: false } });
    expect(await bcrypt.compare(resetPassword, stored.passwordHash!)).toBe(true);
    currentPassword = resetPassword;
    expect((await db.studentPasswordResetRequest.findUniqueOrThrow({ where: { id: row.id } })).handledBy).toBeTruthy();
  });
  it('rejects a wrong current password without ending a valid student session', async () => {
    await post('student/change-password', await login()).send({ currentPassword: 'wrong', newPassword: 'NewStudent123!' }).expect(403);
    await login();
  });
  it('changes the student password and invalidates all prior sessions', async () => {
    const token = await login();
    await post('student/change-password', token).send({ currentPassword, newPassword: 'NewStudent123!' }).expect(201);
    await post('student/change-password', token).send({ currentPassword: 'NewStudent123!', newPassword: 'AgainStudent123!' }).expect(401);
    await post('student/verify').send({ studentId: student.studentId, password: currentPassword }).expect(401);
    currentPassword = 'NewStudent123!';
    await login();
  });
  it('rejects a too-long UTF-8 password before bcrypt can truncate it', async () => {
    await post('student/change-password', await login()).send({ currentPassword, newPassword: '學'.repeat(30) }).expect(400);
  });
  it('hashes teacher reset codes, enforces cooldown, and consumes them once', async () => {
    const send = jest.mocked((auth as any).sendPasswordResetEmail);
    await post('request-reset').send({ email: teacher.email }).expect(201);
    const code = sentCode;
    const stored = await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } });
    expect(stored.resetPasswordToken).not.toBe(code);
    expect(stored.resetPasswordToken).toHaveLength(64);
    const calls = send.mock.calls.length;
    await post('request-reset').send({ email: teacher.email }).expect(201);
    expect(send.mock.calls).toHaveLength(calls);
    const reset = { email: teacher.email, code, newPassword: 'NewTeacher123!' };
    const responses = await Promise.all([post('reset-password').send(reset), post('reset-password').send(reset)]);
    expect(responses.map(row => row.status).sort()).toEqual([201, 400]);
    await request(app.getHttpServer()).get('/api/auth/student/reset-requests').set('Authorization', `Bearer ${teacherToken}`).expect(401);
  });
  it('stops teacher code guessing after five failures', async () => {
    await db.teacher.update({ where: { id: teacher.id }, data: { resetRequestedAt: null } });
    await post('request-reset').send({ email: teacher.email }).expect(201);
    const valid = sentCode;
    const invalid = valid === '000000' ? '111111' : '000000';
    for (let index = 0; index < 5; index++) await post('reset-password').send({ email: teacher.email, code: invalid, newPassword: 'NewTeacher123!' }).expect(400);
    await post('reset-password').send({ email: teacher.email, code: valid, newPassword: 'NewTeacher123!' }).expect(400);
  });
});
