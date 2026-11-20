import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { PrismaService } from '../dist/prisma/prisma.service.js';
import { RecordingRunsService, projectClock } from '../dist/attempts/recording-runs.service.js';
import { RecordingsService } from '../dist/recordings/recordings.service.js';
import { AttemptsService } from '../dist/attempts/attempts.service.js';
import { taskUnits, phaseAt } from '@speakingwise/shared';

const database = process.env.SPEAKING_RECORDING_TEST_DATABASE_URL;
if (!database) throw new Error('SPEAKING_RECORDING_TEST_DATABASE_URL is required');
const url = new URL(database);
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.includes('speaking_auth_test')) throw new Error('Only isolated local speaking_auth_test databases are allowed');
process.env.DATABASE_URL = database;
const db = new PrismaService();
const runs = new RecordingRunsService(db);
const objects = new Map(), jobs = new Map(), checks = [];
let puts = 0, failStorage = false, failQueue = false;
const storage = { buildKey: (_u, _a, id) => `test/${id}`, put: async (key, bytes) => { puts++; if (failStorage) throw new Error('Storage unavailable'); objects.set(key, bytes); }, get: async key => objects.get(key) };
const queue = { add: async (_name, data, options) => { if (failQueue) throw new Error('Queue unavailable'); if (!jobs.has(options.jobId)) jobs.set(options.jobId, data); } };
const recordings = new RecordingsService(db, storage, queue);
const upload = recordings.upload.bind(recordings);
// Supply each fixture's run metadata exactly as multipart clients do.
recordings.upload = async (userId, attemptId, file, input) => {
  const attempt = await db.attempt.findUniqueOrThrow({ where: { id: attemptId }, select: { recordingRunId: true } });
  return upload(userId, attemptId, file, { runId: attempt.recordingRunId, ...input });
};
const users = [], tasks = [], sessions = [], classes = [];
let exam;
const check = async (name, action) => { await action(); checks.push(name); console.log(`PASS ${name}`); };
const reject = async (promise, status) => assert.rejects(promise, error => error.status === status);
const event = (userId, id, kind, fields = {}) => runs.event(userId, id, { id: randomUUID(), kind, ...fields });
const reserve = (userId, taskId, fields = {}) => runs.reserve(userId, { id: randomUUID(), taskId, mode: 'PRACTICE', questionIndex: 0, ...fields });
const audio = (bytes = 'test audio') => ({ buffer: Buffer.from(bytes), size: bytes.length, mimetype: 'audio/webm' });
async function stop(userId, run, durationMs = 1500, signalPeak = 0.1) {
  await event(userId, run.id, 'START');
  await db.recordingRun.update({ where: { id: run.id }, data: { startedAt: new Date(Date.now() - durationMs - 100), roleStartedAt: new Date(Date.now() - durationMs - 100) } });
  return event(userId, run.id, 'STOP', { durationMs, signalPeak });
}
try {
  const tag = `recording-${Date.now()}`;
  for (const role of ['STUDENT', 'STUDENT', 'TEACHER', 'TEACHER', 'ADMIN']) users.push(await db.user.create({ data: { email: `${tag}-${role}-${users.length}@example.com`, name: `Recording test ${role}`, role, passwordHash: 'test-only' } }));
  const [student, other, teacher, outsider, admin] = users;
  exam = await db.exam.create({ data: { name: tag, type: 'IELTS' } });
  for (const [i, type] of ['READ_ALOUD', 'IELTS_PART_3', 'READ_ALOUD', 'READ_ALOUD', 'READ_ALOUD', 'READ_ALOUD'].entries()) tasks.push(await db.task.create({ data: { examId: exam.id, taskType: type, order: i, title: tag, prompt: 'Discuss your learning experience.', content: type === 'IELTS_PART_3' ? { question: 'How do you learn?', followUp: 'Why does practice help?' } : {}, timing: { prepareSec: 0, answerSec: 30 } } }));
  const classroom = await db.speakingClass.create({ data: { name: tag, teacherId: teacher.id, members: { create: { userId: student.id } } } }); classes.push(classroom.id);
  let first;
  await check('Reservation and microphone cancellation do not charge a take', async () => {
    first = await reserve(student.id, tasks[0].id);
    assert.equal(first.quota.used, 0); assert.equal(first.quota.reserved, 1);
    const cancelled = await event(student.id, first.id, 'CANCEL'); assert.equal(cancelled.quota.remaining, 3);
  });
  await check('Repeated reservation and START acknowledgement loss reuse one run and charge once', async () => {
    const input = { id: randomUUID(), taskId: tasks[0].id, mode: 'PRACTICE', questionIndex: 0 };
    first = await runs.reserve(student.id, input); const again = await runs.reserve(student.id, input); assert.equal(first.id, again.id);
    const request = { id: randomUUID(), kind: 'START' };
    await runs.event(student.id, first.id, request); const ack = await runs.event(student.id, first.id, request);
    assert.equal(ack.quota.used, 1); assert.equal(ack.events.length, 1);
  });
  await check('Two devices racing for the final quota only obtain one reservation', async () => {
    const second = await reserve(student.id, tasks[0].id); await stop(student.id, second);
    const results = await Promise.allSettled([reserve(student.id, tasks[0].id), reserve(student.id, tasks[0].id)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(results.find(r => r.status === 'rejected').reason.status, 403);
  });
  await check('Practice cannot forge session IDs to bypass quota; old creation endpoint cannot bypass it', async () => {
    await reject(reserve(student.id, tasks[0].id, { sessionId: randomUUID() }), 400);
    await reject(new AttemptsService(db).create(student.id, { taskId: tasks[0].id, mode: 'PRACTICE' }), 400);
  });
  await check('Blank and under-one-second recordings count but never queue AI scoring', async () => {
    for (const [duration, signal, reason] of [[1500, 0, 'BLANK'], [200, 0.2, 'TOO_SHORT']]) {
      const run = await reserve(student.id, tasks[2].id); const ended = await stop(student.id, run, duration, signal);
      assert.equal(ended.reason, reason); const size = jobs.size;
      const result = await recordings.upload(student.id, ended.attemptId, audio(reason), { durationMs: duration });
      assert.equal(result.status, 'FAILED'); assert.equal(result.error, reason); assert.equal(jobs.size, size);
      await reject(recordings.retry(student.id, result.id), 400);
    }
    const quota = await runs.availability(student.id, tasks[2].id, 0, 'PRACTICE'); assert.equal(quota.used, 2);
  });
  await check('Device event refunds once; repeated evidence and new event IDs cannot refund twice', async () => {
    const run = await reserve(student.id, tasks[3].id); await event(student.id, run.id, 'START');
    const request = { id: randomUUID(), kind: 'DEVICE', evidence: 'track-ended' };
    const ended = await runs.event(student.id, run.id, request); const replay = await runs.event(student.id, run.id, request);
    assert.equal(ended.quota.used, 0); assert.equal(replay.quota.remaining, 3);
    await reject(event(student.id, run.id, 'DEVICE', { evidence: 'track-ended' }), 409);
    await reject(recordings.upload(student.id, ended.attemptId, audio(), { durationMs: 0 }), 409);
  });
  await check('Unknown tab/network interruption stays charged and enters assigned-teacher review', async () => {
    const run = await reserve(student.id, tasks[3].id); await event(student.id, run.id, 'START');
    const ended = await event(student.id, run.id, 'DEVICE', { evidence: 'unknown' });
    assert.equal(ended.status, 'REVIEW_REQUIRED'); assert.equal(ended.quota.used, 1);
    assert((await runs.reviews(teacher.id)).some(r => r.id === run.id)); assert.equal((await runs.reviews(outsider.id)).length, 0);
    await reject(runs.review(outsider.id, run.id, true, 'Not my student'), 403);
    await reject(runs.review(student.id, run.id, true, 'Self refund'), 403);
    await runs.review(teacher.id, run.id, true, 'Device interruption confirmed');
    await reject(runs.review(admin.id, run.id, true, 'Duplicate refund'), 409);
    assert.equal((await runs.get(student.id, run.id)).quota.used, 0);
  });
  let uploadedRun, firstResult;
  await check('Storage failure retries the original recording ID and preserves its quota charge', async () => {
    uploadedRun = await stop(student.id, await reserve(student.id, tasks[4].id));
    failStorage = true; await assert.rejects(recordings.upload(student.id, uploadedRun.attemptId, audio(), { durationMs: 1500 })); failStorage = false;
    const original = await db.recording.findFirstOrThrow({ where: { attemptId: uploadedRun.attemptId } });
    firstResult = await recordings.upload(student.id, uploadedRun.attemptId, audio(), { durationMs: 1500 });
    assert.equal(firstResult.id, original.id); assert.equal((await runs.get(student.id, uploadedRun.id)).quota.used, 1);
  });
  await check('Received audio with lost ACK returns original result without new file, charge or job', async () => {
    const writes = puts, count = jobs.size;
    const retry = await recordings.upload(student.id, uploadedRun.attemptId, audio(), { durationMs: 1500 });
    assert.equal(retry.id, firstResult.id); assert.equal(puts, writes); assert.equal(jobs.size, count);
    assert.equal(await db.recording.count({ where: { attemptId: uploadedRun.attemptId } }), 1);
  });
  await check('Same recording key with different bytes or duration is rejected without overwrite', async () => {
    await reject(recordings.upload(student.id, uploadedRun.attemptId, audio('changed audio'), { durationMs: 1500 }), 409);
    await reject(recordings.upload(student.id, uploadedRun.attemptId, audio(), { durationMs: 1501 }), 409);
  });
  await check('Queue outage after file receipt is repaired from the persistent outbox', async () => {
    const run = await stop(student.id, await reserve(student.id, tasks[4].id));
    failQueue = true; await assert.rejects(recordings.upload(student.id, run.attemptId, audio('queue test'), { durationMs: 1500 }));
    const received = await runs.get(student.id, run.id); assert.equal(received.status, 'RECEIVED'); assert.equal(received.queuePending, true);
    failQueue = false; const writes = puts; await recordings.dispatchPending();
    assert.equal((await runs.get(student.id, run.id)).queuePending, false); assert.equal(puts, writes);
  });
  await check('Concurrent duplicate upload obtains one storage lease and one recording', async () => {
    const run = await stop(student.id, await reserve(student.id, tasks[4].id));
    const results = await Promise.allSettled([recordings.upload(student.id, run.attemptId, audio(), { durationMs: 1500 }), recordings.upload(student.id, run.attemptId, audio(), { durationMs: 1500 })]);
    assert(results.some(r => r.status === 'fulfilled')); assert.equal(await db.recording.count({ where: { attemptId: run.attemptId } }), 1);
  });
  await check('Another student cannot inspect, mutate or upload this recording', async () => {
    await reject(runs.get(other.id, uploadedRun.id), 404);
    await reject(event(other.id, uploadedRun.id, 'START'), 404);
    await reject(recordings.upload(other.id, uploadedRun.attemptId, audio(), { durationMs: 1500 }), 403);
  });
  await check('An expired upload lease cannot overwrite a newer successful receipt with a late failure', async () => {
    const run = await stop(student.id, await reserve(student.id, tasks[5].id));
    const originalPut = storage.put;
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    let first = true;
    storage.put = async (...args) => { if (first) { first = false; entered(); await gate; throw new Error('Late stale storage failure'); } return originalPut(...args); };
    try {
      const oldRequest = recordings.upload(student.id, run.attemptId, audio(), { durationMs: 1500 }).catch(error => error);
      await started;
      await db.recordingRun.update({ where: { id: run.id }, data: { uploadLeaseUntil: new Date(Date.now() - 1) } });
      const result = await recordings.upload(student.id, run.attemptId, audio(), { durationMs: 1500 });
      release(); await oldRequest;
      assert.equal((await runs.get(student.id, run.id)).status, 'RECEIVED');
      assert.notEqual((await db.recording.findUniqueOrThrow({ where: { id: result.id } })).status, 'FAILED');
    } finally { release(); storage.put = originalPut; }
  });
  await check('Only administrator changes practice limits; exam limit remains one', async () => {
    await reject(runs.setLimit(teacher.id, tasks[5].id, 5), 403);
    await runs.setLimit(admin.id, tasks[5].id, 5);
    assert.equal((await runs.availability(student.id, tasks[5].id, 0, 'PRACTICE')).limit, 5);
    assert.equal((await runs.availability(student.id, tasks[5].id, 0, 'EXAM', randomUUID())).limit, 1);
  });
  await check('Expired microphone reservation cannot start or consume a take', async () => {
    const before = await runs.availability(student.id, tasks[5].id, 0, 'PRACTICE');
    const run = await reserve(student.id, tasks[5].id);
    await db.recordingRun.update({ where: { id: run.id }, data: { expiresAt: new Date(Date.now() - 1) } });
    await reject(event(student.id, run.id, 'START'), 409); assert.equal((await runs.get(student.id, run.id)).quota.used, before.used);
  });
  await check('Discussion uses one 180-second student budget instead of 180 seconds per prompt', async () => {
    const units = taskUnits(tasks[1]); assert.equal(units.length, 1); assert.equal(units[0].studentBudgetSec, 180);
    assert.equal(phaseAt(units[0], Date.now() - 240000, Date.now()).phase, 'answering');
  });
  await check('60 seconds examiner plus 180 seconds student is a 240-second discussion, with no student deduction', async () => {
    const run = await reserve(student.id, tasks[1].id); await event(student.id, run.id, 'START');
    await db.recordingRun.update({ where: { id: run.id }, data: { startedAt: new Date(Date.now() - 240000), role: 'EXAMINER', roleStartedAt: new Date(Date.now() - 60000), studentMs: 120000 } });
    const examiner = await runs.get(student.id, run.id); assert.equal(examiner.studentMs, 120000); assert(examiner.examinerMs >= 60000);
    const switched = await event(student.id, run.id, 'ROLE', { role: 'STUDENT', version: examiner.version, durationMs: 120000 });
    await db.recordingRun.update({ where: { id: run.id }, data: { roleStartedAt: new Date(Date.now() - 60000) } });
    const full = await runs.get(student.id, run.id); assert.equal(full.studentMs, 180000); assert(full.examinerMs >= 60000);
    await reject(event(student.id, run.id, 'STOP', { durationMs: 180001, signalPeak: 0.1 }), 400);
    const ended = await event(student.id, run.id, 'STOP', { durationMs: 180000, signalPeak: 0.1 }); assert.equal(ended.studentMs, 180000);
    assert.equal(ended.events.at(-1).kind, 'STOP');
  });
  await check('Role retries do not duplicate clock time; stale role versions are rejected', async () => {
    const run = await reserve(other.id, tasks[1].id); const started = await event(other.id, run.id, 'START');
    const request = { id: randomUUID(), kind: 'ROLE', role: 'WAITING', version: started.version, durationMs: 0 };
    const paused = await runs.event(other.id, run.id, request); const retry = await runs.event(other.id, run.id, request);
    assert.equal(retry.version, paused.version); assert.equal(retry.studentMs, 0);
    await reject(event(other.id, run.id, 'ROLE', { role: 'STUDENT', version: started.version }), 409);
    await reject(runs.event(other.id, run.id, { ...request, role: 'STUDENT' }), 409);
    assert.equal(projectClock({ ...paused, roleStartedAt: new Date(Date.now() - 60000) }).studentMs, 0);
  });
  await check('Exam device interruption restores the one take without creating a second exam answer', async () => {
    const session = await db.examSession.create({ data: { userId: student.id, examId: exam.id, mode: 'EXAM', status: 'IN_PROGRESS', endsAt: new Date(Date.now() + 600000), items: { create: { taskId: tasks[0].id, order: 0, state: { units: [{ index: 0, prompt: 'Read.', readSec: 0, listenSec: 0, prepareSec: 0, answerSec: 30, bufferSec: 0 }], unitIndex: 0, startedAt: Date.now(), done: false, skipped: [] } } } } }); sessions.push(session.id);
    const input = { mode: 'EXAM', sessionId: session.id };
    const run = await reserve(student.id, tasks[0].id, input); await event(student.id, run.id, 'START');
    await reject(reserve(student.id, tasks[0].id, input), 403);
    await event(student.id, run.id, 'DEVICE', { evidence: 'recorder-error' });
    const retry = await reserve(student.id, tasks[0].id, input); assert.equal(retry.attemptId, run.attemptId); assert.notEqual(retry.id, run.id);
    await reject(recordings.upload(student.id, retry.attemptId, audio(), { durationMs: 1500, runId: run.id }), 409);
    assert.equal(await db.attempt.count({ where: { sessionId: session.id } }), 1);
  });
  await check('Saved practice recordings have separate idempotent score requests without charging another recording take', async () => {
    const run = await reserve(other.id, tasks[5].id); const stopped = await stop(other.id, run);
    const received = await recordings.upload(other.id, stopped.attemptId, audio('score request fixture'), { durationMs: stopped.durationMs });
    assert.equal(received.scoreRequested, false); assert.equal(received.canRequestScore, true);
    const quota = (await runs.get(other.id, run.id)).quota.used, requestId = randomUUID();
    const responses = await Promise.all([1, 2, 3].map(() => recordings.requestScore(other.id, received.id, requestId)));
    assert(responses.every(response => response.scoreRequested)); assert.equal((await runs.get(other.id, run.id)).quota.used, quota);
    assert(jobs.has(`score-${received.id}`)); await reject(recordings.requestScore(student.id, received.id, randomUUID()), 404);
    const another = await reserve(other.id, tasks[5].id); const ended = await stop(other.id, another); const second = await recordings.upload(other.id, ended.attemptId, audio('another recording'), { durationMs: ended.durationMs });
    await reject(recordings.requestScore(other.id, second.id, requestId), 409);
  });
  const output = new URL('../../../../_codex_artifacts/recording-runs/', import.meta.url); mkdirSync(output, { recursive: true });
  writeFileSync(new URL('integration.json', output), JSON.stringify({ passed: true, tests: checks.length, checks, storage: 'in-memory test double', queue: 'idempotent test double', clock: 'controlled database timestamps' }, null, 2));
  console.log(JSON.stringify({ passed: true, tests: checks.length }));
} finally {
  const ids = users.map(u => u.id);
  await db.attempt.deleteMany({ where: { userId: { in: ids } } });
  await db.recordingRun.deleteMany({ where: { userId: { in: ids } } });
  await db.examSession.deleteMany({ where: { id: { in: sessions } } });
  await db.speakingClass.deleteMany({ where: { id: { in: classes } } });
  if (exam) await db.exam.delete({ where: { id: exam.id } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
