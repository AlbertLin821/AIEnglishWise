import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { AuthModule } from '../dist/auth/auth.module.js';
import { PrismaModule } from '../dist/prisma/prisma.module.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';
import { TeachingModule } from '../dist/users/teaching.module.js';
import { ExamsModule } from '../dist/exams/exams.module.js';
import { StorageService } from '../dist/storage/storage.service.js';
const database = process.env.SPEAKING_SECURITY_TEST_DATABASE_URL;
const url = new URL(database);
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.includes('speaking_auth_test')) throw new Error('Isolated local database required');
process.env.DATABASE_URL = database; process.env.JWT_SECRET = 'outwise-class-publication-test';
const users = [], classes = [], checks = [], tag = `publication-${Date.now()}`;
let app, db, exam;
const check = async (name, fn) => { await fn(); checks.push(name); console.log(`PASS ${name}`); };
try {
  const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PrismaModule, AuthModule, TeachingModule, ExamsModule] }).overrideProvider(StorageService).useValue({ get: async () => Buffer.from('test-only-recording') }).compile();
  app = module.createNestApplication(); app.setGlobalPrefix('api'); app.use(cookieParser()); await app.init(); db = app.get(PrismaService);
  const call = (method, path, token) => request(app.getHttpServer())[method](`/api/${path}`).set('Authorization', `Bearer ${token}`);
  const hash = await bcrypt.hash('Publication123!', 4);
  for (const role of ['TEACHER', 'TEACHER', 'STUDENT', 'STUDENT', 'ADMIN']) users.push(await db.user.create({ data: { email: `${tag}-${users.length}@example.com`, name: `Publication ${role}`, role, passwordHash: hash } }));
  const tokens = []; for (const user of users) tokens.push((await request(app.getHttpServer()).post('/api/auth/login').send({ email: user.email, password: 'Publication123!' }).expect(200)).body.accessToken);
  for (const teacher of users.slice(0, 2)) classes.push(await db.speakingClass.create({ data: { name: `${tag}-${classes.length}`, teacherId: teacher.id, members: { create: { userId: users[2].id } } } }));
  exam = await db.exam.create({ data: { name: tag, type: 'TOEIC', sections: { create: { title: 'Original section', order: 1, tasks: { create: [] } } } } });
  const section = await db.examSection.findFirstOrThrow({ where: { examId: exam.id } });
  const task = await db.task.create({ data: { examId: exam.id, sectionId: section.id, order: 1, title: 'Original task', taskType: 'READ_ALOUD', prompt: 'Read the original sentence.', content: { text: 'The library is quiet.' }, timing: { answerSec: 30, prepareSec: 0 } } });
  const path = `teaching/classes/${classes[0].id}/publications`, body = { examId: exam.id, maxRuns: 1, feedbackLocale: 'VI', active: true };
  await check('Teachers publish only their own class; students cannot publish or inspect class settings', async () => {
    await call('post', path, tokens[1]).send(body).expect(404); await call('post', path, tokens[2]).send(body).expect(403); await call('get', path, tokens[2]).expect(403);
    await call('post', path, tokens[0]).send(body).expect(201); assert.equal((await call('get', path, tokens[0]).expect(200)).body.length, 1);
  });
  await check('Only active class members see assigned assessments or can start a session', async () => {
    assert.equal((await call('get', 'sessions/available', tokens[2]).expect(200)).body.length, 1); assert.equal((await call('get', 'sessions/available', tokens[3]).expect(200)).body.length, 0);
    await call('post', 'sessions', tokens[3]).send({ examId: exam.id, classId: classes[0].id }).expect(403);
    await call('post', 'sessions', tokens[2]).send({ examId: exam.id, classId: classes[1].id }).expect(403);
  });
  let first;
  await check('Concurrent start retries create one session and preserve the publication snapshot', async () => {
    await db.task.update({ where: { id: task.id }, data: { prompt: 'Changed bank prompt.', timing: { answerSec: 90 } } });
    const responses = await Promise.all([1, 2, 3].map(() => call('post', 'sessions', tokens[2]).send({ examId: exam.id, classId: classes[0].id }).expect(201)));
    first = responses[0].body.id; assert(responses.every(response => response.body.id === first));
    const session = (await call('get', `sessions/${first}`, tokens[2]).expect(200)).body;
    assert.equal(session.classId, classes[0].id); assert.equal(session.publicationSnapshot.feedbackLocale, 'VI'); assert.equal(session.publicationSnapshot.runNumber, 1);
    assert.equal(session.items[0].task.prompt, 'Read the original sentence.'); assert.equal(session.unit.answerSec, 30);
  });
  await check('Run limits are enforced atomically; raising the limit creates an independent second session', async () => {
    await db.examSession.update({ where: { id: first }, data: { status: 'SUBMITTED' } });
    await call('post', 'sessions', tokens[2]).send({ examId: exam.id, classId: classes[0].id }).expect(403);
    await call('post', path, tokens[0]).send({ ...body, maxRuns: 2, feedbackLocale: 'EN' }).expect(201);
    const next = (await call('post', 'sessions', tokens[2]).send({ examId: exam.id, classId: classes[0].id }).expect(201)).body;
    assert.notEqual(next.id, first);
    const session = (await call('get', `sessions/${next.id}`, tokens[2]).expect(200)).body;
    assert.equal(session.publicationSnapshot.feedbackLocale, 'EN'); assert.equal(session.publicationSnapshot.runNumber, 2);
    assert.equal((await db.examSession.findUniqueOrThrow({ where: { id: first } })).publicationSnapshot.feedbackLocale, 'VI');
  });
  await check('New class-tagged scores never leak into another class sharing the same student', async () => {
    for (const [index, classroom] of classes.entries()) await db.attempt.create({ data: { userId: users[2].id, taskId: task.id, classId: classroom.id, mode: 'EXAM', status: 'SCORED', recordings: { create: { objectKey: `${tag}-${index}`, mimeType: 'audio/webm', sizeBytes: 10, durationMs: 1000, status: 'UPLOADED' } }, score: { create: { overall: 60 + index * 20, dimensions: {}, details: {}, model: 'fixture', promptVersion: 'fixture' } } } });
    await db.attempt.create({ data: { userId: users[2].id, taskId: task.id, mode: 'PRACTICE', recordings: { create: { objectKey: `${tag}-ambiguous`, mimeType: 'audio/webm', sizeBytes: 10, durationMs: 1000, status: 'UPLOADED' } } } });
    for (const index of [0, 1]) {
      const response = (await call('get', `teaching/classes/${classes[index].id}/results`, tokens[index]).expect(200)).body;
      assert.equal(response.total, 1); assert.equal(response.items[0].score.overall, 60 + index * 20);
      const attemptId = response.items[0].id;
      const detail = (await call('get', `teaching/classes/${classes[index].id}/attempts/${attemptId}`, tokens[index]).expect(200)).body;
      const audioPath = `teaching/classes/${classes[index].id}/attempts/${attemptId}/recordings/${detail.recordings[0].id}/audio`;
      const audio = await call('get', audioPath, tokens[index]).expect(200); assert.equal(audio.headers['cache-control'], 'private, no-store');
      await call('get', audioPath, tokens[1 - index]).expect(404);
      await call('get', `teaching/classes/${classes[1 - index].id}/attempts/${attemptId}`, tokens[1 - index]).expect(404);
      const csv = (await call('get', `teaching/classes/${classes[index].id}/export`, tokens[index]).expect(200)).text;
      assert(!csv.includes(`${tag}-ambiguous`));
    }
    await call('get', `teaching/classes/${classes[1].id}/results`, tokens[0]).expect(404);
  });
  await check('Closing a publication prevents new sessions while retaining an existing student session', async () => {
    await call('post', path, tokens[0]).send({ ...body, active: false }).expect(201);
    assert.equal((await call('get', 'sessions/available', tokens[2]).expect(200)).body.length, 0);
    await call('post', 'sessions', tokens[2]).send({ examId: exam.id, classId: classes[0].id }).expect(403);
    await call('get', `sessions/${first}`, tokens[2]).expect(200);
  });
  const report = { passed: true, tests: checks.length, checks }; const destination = new URL('../../../../_codex_artifacts/class-publications/integration.json', import.meta.url); mkdirSync(new URL('.', destination), { recursive: true }); writeFileSync(destination, JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
} finally {
  if (db) { await db.attempt.deleteMany({ where: { userId: { in: users.map(user => user.id) } } }); await db.examSession.deleteMany({ where: { userId: { in: users.map(user => user.id) } } }); await db.speakingClass.deleteMany({ where: { id: { in: classes.map(classroom => classroom.id) } } }); if (exam) await db.exam.delete({ where: { id: exam.id } }); await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } }); }
  await app?.close();
}
