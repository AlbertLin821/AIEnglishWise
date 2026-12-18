import { randomBytes as newPasswordBytes } from 'node:crypto';
const initialPassword = newPasswordBytes(18).toString('base64url');
const resetPassword = newPasswordBytes(18).toString('base64url');
const recreatedPassword = newPasswordBytes(18).toString('base64url');
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { AuthModule } from '../dist/auth/auth.module.js';
import { AccountSecurityService } from '../dist/auth/account-security.service.js';
import { PrismaModule } from '../dist/prisma/prisma.module.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';
import { TeachingModule } from '../dist/users/teaching.module.js';
import { UsersModule } from '../dist/users/users.module.js';
import { StorageService } from '../dist/storage/storage.service.js';

const database = process.env.SPEAKING_SECURITY_TEST_DATABASE_URL;
if (!database) throw new Error('SPEAKING_SECURITY_TEST_DATABASE_URL is required');
const url = new URL(database);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.includes('speaking_auth_test')) throw new Error('Only an isolated local speaking_auth_test database is allowed');
process.env.DATABASE_URL = database;
process.env.JWT_SECRET = 'outwise-isolated-speaking-security-test';
const checks = [];
const userIds = [], classIds = [], examIds = [];
let app, db;
const tag = `security-${Date.now()}`;
const check = async (name, fn) => { await fn(); checks.push(name); };
let code, sendCount = 0;

try {
  const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PrismaModule, AuthModule, TeachingModule, UsersModule] }).overrideProvider(StorageService).useValue({ get: async () => Buffer.from('test-only-recording') }).compile();
  app = module.createNestApplication(); app.setGlobalPrefix('api'); app.use(cookieParser()); await app.init();
  db = app.get(PrismaService);
  const security = app.get(AccountSecurityService);
  security.sendCode = async (_email, value) => { code = value; sendCount++; };
  const post = (path, token) => { const call = request(app.getHttpServer()).post(`/api/${path}`); return token ? call.set('Authorization', `Bearer ${token}`) : call; };
  const get = (path, token) => request(app.getHttpServer()).get(`/api/${path}`).set('Authorization', `Bearer ${token}`);
  const login = async (email, password) => {
    const response = await post('auth/login').send({ email, password }).expect(200);
    return { ...response.body, cookie: response.headers['set-cookie'][0].split(';')[0] };
  };
  const passwordHash = await bcrypt.hash('Teacher123!', 4);
  const admin = await db.user.create({ data: { email: `${tag}-admin@example.com`, name: 'Security administrator', role: 'ADMIN', passwordHash } }); userIds.push(admin.id);
  const outsider = await db.user.create({ data: { email: `${tag}-other@example.com`, name: 'Other teacher', role: 'TEACHER', passwordHash } }); userIds.push(outsider.id);
  const adminSession = await login(admin.email, 'Teacher123!');
  const outsiderSession = await login(outsider.email, 'Teacher123!');
  let teacher, teacherSession, classroom, otherClass, student, studentSession, pending;

  await check('Public self-registration is rejected without creating an account', async () => {
    await post('auth/register').send({ email: `${tag}-public@example.com`, name: 'No registration', password: 'Student123!' }).expect(403);
    assert.equal(await db.user.count({ where: { email: `${tag}-public@example.com` } }), 0);
  });
  await check('Invalid and unknown login credentials return the same message', async () => {
    const wrong = await post('auth/login').send({ email: admin.email, password: 'wrong' }).expect(401);
    const absent = await post('auth/login').send({ email: `${tag}-absent@example.com`, password: 'wrong' }).expect(401);
    assert.equal(wrong.body.message, absent.body.message);
  });
  await check('Only an administrator can create a teacher', async () => {
    const body = { email: `${tag}-teacher@example.com`, name: 'Assigned teacher', role: 'TEACHER', password: 'Teacher123!' };
    await post('account-security/accounts', outsiderSession.accessToken).send(body).expect(403);
    const response = await post('account-security/accounts', adminSession.accessToken).send(body).expect(201);
    assert.equal(response.body.passwordHash, undefined); teacher = response.body; userIds.push(teacher.id);
    teacherSession = await login(teacher.email, 'Teacher123!');
  });
  await check('An administrator assigns a class to the new teacher', async () => {
    const body = { name: `${tag}-class`, emails: [], teacherEmail: teacher.email };
    await post('teaching/classes', teacherSession.accessToken).send({ name: 'Unauthorized new class', emails: [] }).expect(403);
    classroom = (await post('teaching/classes', adminSession.accessToken).send(body).expect(201)).body; classIds.push(classroom.id);
    assert.equal(classroom.teacherId, teacher.id);
    otherClass = await db.speakingClass.create({ data: { name: `${tag}-other`, teacherId: outsider.id } }); classIds.push(otherClass.id);
    const owned = await get('teaching/classes', teacherSession.accessToken).expect(200);
    assert.deepEqual(owned.body.map(row => row.id), [classroom.id]);
  });
  await check('Teacher provisioning retries return one independent account and reject changed payloads', async () => {
    const body = { email: `${tag}-idempotent@example.com`, name: 'Retry teacher', role: 'TEACHER', password: 'Teacher123!', provisionRequestId: randomUUID() };
    const responses = await Promise.all([1, 2].map(() => post('account-security/accounts', adminSession.accessToken).send(body).expect(201)));
    userIds.push(responses[0].body.id);
    assert.equal(responses[0].body.id, responses[1].body.id);
    assert.equal(await db.user.count({ where: { provisionRequestId: body.provisionRequestId } }), 1);
    await post('account-security/accounts', adminSession.accessToken).send({ ...body, password: 'Different123!' }).expect(409);
    await post('account-security/accounts', outsiderSession.accessToken).send(body).expect(403);
  });
  await check('Teachers create students only in their own class', async () => {
    const body = { email: `${tag}-student@example.com`, name: 'Security student', role: 'STUDENT', password: initialPassword, classId: otherClass.id };
    await post('account-security/accounts', teacherSession.accessToken).send(body).expect(403);
    student = (await post('account-security/accounts', teacherSession.accessToken).send({ ...body, classId: classroom.id }).expect(201)).body;
    userIds.push(student.id); assert.equal(student.passwordHash, undefined);
    studentSession = await login(student.email, initialPassword);
  });
  await check('Students cannot provision accounts or read staff reset requests', async () => {
    await post('account-security/accounts', studentSession.accessToken).send({ email: `${tag}-forbidden@example.com`, name: 'No', role: 'STUDENT', password: recreatedPassword, classId: classroom.id }).expect(403);
    await get('account-security/requests', studentSession.accessToken).expect(403);
  });
  await check('Student recovery acknowledgements do not disclose account existence', async () => {
    const known = await post('account-security/student-reset').send({ email: student.email }).expect(201);
    const unknown = await post('account-security/student-reset').send({ email: `${tag}-unknown@example.com` }).expect(201);
    assert.deepEqual(known.body, unknown.body);
    await Promise.all(Array.from({ length: 4 }, () => post('account-security/student-reset').send({ email: student.email }).expect(201)));
    assert.equal(await db.studentPasswordRequest.count({ where: { userId: student.id, status: 'pending' } }), 1);
    pending = await db.studentPasswordRequest.findFirstOrThrow({ where: { userId: student.id, status: 'pending' } });
  });
  await check('Reset inboxes are limited to the assigned teacher and administrator', async () => {
    for (const token of [teacherSession.accessToken, adminSession.accessToken]) {
      const response = await get('account-security/requests', token).expect(200);
      assert.ok(response.body.some(row => row.id === pending.id)); assert.ok(!JSON.stringify(response.body).includes('passwordHash'));
    }
    assert.deepEqual((await get('account-security/requests', outsiderSession.accessToken).expect(200)).body, []);
    await post(`account-security/requests/${pending.id}/resolve`, outsiderSession.accessToken).send({newPassword: newPasswordBytes(18).toString('base64url')}).expect(403);
  });
  await check('Concurrent handlers reset a request once and revoke old access and refresh tokens', async () => {
    const results = await Promise.all([teacherSession, adminSession].map(session => post(`account-security/requests/${pending.id}/resolve`, session.accessToken).send({newPassword: resetPassword})));
    assert.deepEqual(results.map(row => row.status).sort(), [201, 409]);
    await get('users/me', studentSession.accessToken).expect(401);
    await post('auth/refresh').set('Cookie', studentSession.cookie).send({}).expect(401);
    assert.ok((await db.studentPasswordRequest.findUniqueOrThrow({ where: { id: pending.id } })).handledBy);
    studentSession = await login(student.email, resetPassword);
  });
  await check('Password changes validate the old password and invalidate all prior sessions', async () => {
    await post('account-security/change-password', studentSession.accessToken).send({ currentPassword: 'wrong', newPassword: 'Changed123!' }).expect(403);
    await post('account-security/change-password', studentSession.accessToken).send({ currentPassword: resetPassword, newPassword: '學'.repeat(30) }).expect(400);
    await post('account-security/change-password', studentSession.accessToken).send({ currentPassword: resetPassword, newPassword: 'ChangedStudent123!' }).expect(201);
    assert.ok((await db.user.findUniqueOrThrow({ where: { id: student.id } })).passwordChangedAt instanceof Date);
    await get('users/me', studentSession.accessToken).expect(401);
    await post('auth/refresh').set('Cookie', studentSession.cookie).send({}).expect(401);
    studentSession = await login(student.email, 'ChangedStudent123!');
  });
  await check('Refresh tokens rotate atomically when submitted concurrently', async () => {
    const results = await Promise.all([1, 2].map(() => post('auth/refresh').set('Cookie', studentSession.cookie).send({})));
    assert.deepEqual(results.map(row => row.status).sort(), [200, 401]);
  });
  await check('Teacher verification codes are hashed and resend cooldown is enforced', async () => {
    await post('account-security/email-code').send({ email: teacher.email }).expect(201);
    const stored = await db.user.findUniqueOrThrow({ where: { id: teacher.id } });
    assert.notEqual(stored.resetCodeHash, code); assert.equal(stored.resetCodeHash.length, 64);
    const count = sendCount;
    await post('account-security/email-code').send({ email: teacher.email }).expect(201); assert.equal(sendCount, count);
  });
  await check('Email codes are single-use and revoke teacher sessions', async () => {
    const body = { email: teacher.email, code, newPassword: 'ChangedTeacher123!' };
    const responses = await Promise.all([1, 2].map(() => post('account-security/reset-password').send(body)));
    assert.deepEqual(responses.map(row => row.status).sort(), [201, 400]);
    await get('users/me', teacherSession.accessToken).expect(401);
    await post('auth/refresh').set('Cookie', teacherSession.cookie).send({}).expect(401);
    teacherSession = await login(teacher.email, 'ChangedTeacher123!');
  });
  await check('Five invalid code attempts lock the challenge and expired codes are rejected', async () => {
    await db.user.update({ where: { id: teacher.id }, data: { resetCodeRequestedAt: null } });
    await post('account-security/email-code').send({ email: teacher.email }).expect(201);
    const valid = code, invalid = valid === '000000' ? '111111' : '000000';
    for (let count = 0; count < 5; count++) await post('account-security/reset-password').send({ email: teacher.email, code: invalid, newPassword: 'NoChange123!' }).expect(400);
    await post('account-security/reset-password').send({ email: teacher.email, code: valid, newPassword: 'NoChange123!' }).expect(400);
    await db.user.update({ where: { id: teacher.id }, data: { resetCodeAttempts: 0, resetCodeExpiresAt: new Date(0) } });
    await post('account-security/reset-password').send({ email: teacher.email, code: valid, newPassword: 'NoChange123!' }).expect(400);
  });
  await check('Mail transport failures remove the undelivered challenge', async () => {
    await db.user.update({ where: { id: teacher.id }, data: { resetCodeRequestedAt: null } });
    security.sendCode = async () => { throw new Error('Mail unavailable'); };
    await post('account-security/email-code').send({ email: teacher.email }).expect(400);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: teacher.id } })).resetCodeHash, null);
  });
  await check('Class deletion retains scores and prevents new enrollment in the deleted class', async () => {
    const exam = await db.exam.create({ data: { name: tag, type: 'TOEIC', tasks: { create: { taskType: 'READ_ALOUD', order: 1, title: 'History fixture', prompt: 'Read the sentence.', content: {}, timing: { answerSec: 30 } } } }, include: { tasks: true } }); examIds.push(exam.id);
    const attempt = await db.attempt.create({ data: { userId: student.id, classId: classroom.id, taskId: exam.tasks[0].id, mode: 'PRACTICE', status: 'SCORED', recordings: { create: { objectKey: 'synthetic-security-fixture', mimeType: 'audio/webm', durationMs: 1000, sizeBytes: 10, status: 'UPLOADED' } }, score: { create: { overall: 77, dimensions: {}, details: {}, model: 'fixture', promptVersion: 'fixture' } } } });
    await request(app.getHttpServer()).delete(`/api/teaching/classes/${classroom.id}`).set('Authorization', `Bearer ${outsiderSession.accessToken}`).expect(404);
    const deleted = await request(app.getHttpServer()).delete(`/api/teaching/classes/${classroom.id}`).set('Authorization', `Bearer ${teacherSession.accessToken}`).expect(200);
    assert.equal(deleted.body.historyRetained, true);
    assert.equal((await db.attempt.findUniqueOrThrow({ where: { id: attempt.id }, include: { score: true } })).score.overall, 77);
    assert.equal((await get('teaching/classes', teacherSession.accessToken).expect(200)).body.length, 0);
    assert.equal((await get('teaching/classes?includeDeleted=true', teacherSession.accessToken).expect(200)).body.length, 1);
    assert.equal((await get(`teaching/classes/${classroom.id}/results`, teacherSession.accessToken).expect(200)).body.items[0].score.overall, 77);
    await post('account-security/accounts', teacherSession.accessToken).send({ email: `${tag}-late@example.com`, name: 'No', role: 'STUDENT', classId: classroom.id }).expect(403);
  });
  await check('Permanent student deletion revokes access, keeps scores, frees email and never transfers history', async () => {
    const path = `/api/teaching/classes/${classroom.id}/students/${student.id}?permanent=true`;
    await db.speakingClass.update({ where: { id: classroom.id }, data: { deletedAt: null } });
    await db.classMember.update({ where: { classId_userId: { classId: classroom.id, userId: student.id } }, data: { removedAt: null } });
    await db.classMember.create({ data: { classId: otherClass.id, userId: student.id } });
    await request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${outsiderSession.accessToken}`).expect(404);
    await request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${teacherSession.accessToken}`).expect(403);
    const session = await login(student.email, 'ChangedStudent123!');
    const originalCount = await db.attempt.count({ where: { userId: student.id } });
    await request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${adminSession.accessToken}`).expect(200);
    await request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${adminSession.accessToken}`).expect(200);
    await get('users/me', session.accessToken).expect(401);
    await post('auth/refresh').set('Cookie', session.cookie).send({}).expect(401);
    await post('auth/login').send({ email: student.email, password: 'ChangedStudent123!' }).expect(401);
    assert.equal(await db.attempt.count({ where: { userId: student.id } }), originalCount);
    const results = (await get(`teaching/classes/${classroom.id}/results`, teacherSession.accessToken).expect(200)).body;
    assert.equal(results.items[0].user.email, student.email); assert.ok(results.items[0].user.deletedAt);
    const recreated = (await post('account-security/accounts', teacherSession.accessToken).send({ email: student.email, name: 'Recreated student', role: 'STUDENT', classId: classroom.id }).expect(201)).body;
    userIds.push(recreated.id); assert.notEqual(recreated.id, student.id);
    assert.equal(await db.attempt.count({ where: { userId: recreated.id } }), 0);
    await login(student.email, recreatedPassword);
  });
  await check('Repeated invalid sign-in attempts are throttled', async () => {
    for (let count = 0; count < 10; count++) await post('auth/login').send({ email: outsider.email, password: 'incorrect' }).expect(401);
    await post('auth/login').send({ email: outsider.email, password: 'incorrect' }).expect(429);
  });
  await check('Tokens with the other platform subject format are rejected', async () => {
    const token = await app.get(JwtService).signAsync({ sub: 123, email: 'writing@example.com', role: 'student', authVersion: 0 });
    await get('users/me', token).expect(401);
  });
  await check('Malformed refresh cookies do not cause server errors', async () => {
    await post('auth/refresh').set('Cookie', 'sw_refresh=j:%5B%5D').send({}).expect(401);
    await post('auth/logout').set('Cookie', 'sw_refresh=j:%5B%5D').send({}).expect(204);
  });
  const report = { checkedAt: new Date().toISOString(), passed: true, tests: checks.length, checks, mailDelivery: 'stubbed, not a real SMTP delivery' };
  const reportUrl = new URL('../../../../_codex_artifacts/speaking-account-security/integration.json', import.meta.url);
  mkdirSync(new URL('.', reportUrl), { recursive: true }); writeFileSync(reportUrl, JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify(report, null, 2));
} finally {
  if (db) {
    await db.exam.deleteMany({ where: { id: { in: examIds } } });
    await db.studentPasswordRequest.deleteMany({ where: { userId: { in: userIds } } });
    await db.speakingClass.deleteMany({ where: { id: { in: classIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await app?.close();
}
