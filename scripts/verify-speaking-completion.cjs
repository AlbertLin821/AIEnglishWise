const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const requireApi = createRequire(require('node:path').resolve('speaking/apps/api/package.json'));
process.env.DATABASE_URL = 'postgresql://speakingwise:speakingwise@127.0.0.1:5432/speakingwise_ui_review_test';
const { PrismaClient } = requireApi('@prisma/client');
const db = new PrismaClient();
const base = 'http://127.0.0.1:3003/api';
const checks = [];
async function request(route, token, body, expected = 200, method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch(base + route, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.text(); assert.equal(response.status, expected, `${method} ${route}: ${data.slice(0, 500)}`);
  return response.headers.get('content-type')?.includes('json') ? JSON.parse(data) : data;
}
async function user(kind) {
  const email = `${kind}-${Date.now()}@example.test`;
  const session = await request('/auth/register', null, { email, password: 'CompletionTest123!', name: `Completion ${kind}`, locale: 'zh-TW' }, 201);
  if (kind === 'admin' || kind === 'teacher') await db.user.update({ where: { id: session.user.id }, data: { role: kind === 'admin' ? 'ADMIN' : 'TEACHER' } });
  return { ...session, email };
}
async function main() {
  const student = await user('student'); const other = await user('other'); const admin = await user('admin'); const teacher = await user('teacher');
  await request('/sessions', null, undefined, 401);
  await request('/teaching/classes', student.accessToken, undefined, 403);
  await request('/teaching/tasks', teacher.accessToken, undefined, 403);
  checks.push('Role checks: unauthenticated, student and teacher administration boundaries');
  const exams = await request('/exams');
  let seededQuestions = 0;
  for (const exam of exams.filter((item) => !item.name.startsWith('Completion'))) for (const section of exam.sections) for (const task of section.tasks) {
    const detail = await request(`/exams/tasks/${task.id}`); assert.equal(detail.content.completeness, 'complete');
    assert.equal(detail.hints.length, 3); assert(detail.content.audio.length > 0); seededQuestions += detail.content.audio.length;
    for (const audio of detail.content.audio) assert(fs.existsSync('_codex_artifacts/../speaking/apps/web/public' + audio.url.replace('/speaking', '')));
  }
  assert(seededQuestions >= 20); checks.push(`Complete seed materials, 3 hints per locale and prerecorded audio for ${seededQuestions} questions`);
  const classroom = await request('/teaching/classes', teacher.accessToken, { name: 'Completion class', emails: [student.email] }, 201);
  await request(`/teaching/classes/${classroom.id}`, admin.accessToken, { name: 'Renamed completion class', emails: [student.email] }, 200, 'PATCH');
  await request(`/teaching/classes/${classroom.id}/results`, student.accessToken, undefined, 403);
  await request(`/teaching/classes/${classroom.id}`, teacher.accessToken, { name: 'Bad account', emails: ['missing@example.test'] }, 400, 'PATCH');
  const secondTeacher = await user('teacher'); await request(`/teaching/classes/${classroom.id}/results`, secondTeacher.accessToken, undefined, 404);
  checks.push('Class create/update, unknown student rejection and cross-teacher isolation');
  const exam = await request('/teaching/exams', admin.accessToken, { name: 'Completion assessment', type: 'TOEFL' }, 201);
  const task = await request('/teaching/tasks', admin.accessToken, { examId: exam.id, title: 'Completion interview', taskType: 'TAKE_INTERVIEW', prompt: 'Interview topic', content: { questions: [{ no: 1, text: 'First question?', answerSec: 2 }, { no: 2, text: 'Second question?', answerSec: 2 }] }, timing: { prepareSec: 1, answerSec: 2, bufferSec: 0 } }, 201);
  const runs = await Promise.all([request('/sessions', student.accessToken, { examId: exam.id }, 201), request('/sessions', student.accessToken, { examId: exam.id }, 201)]);
  assert.equal(runs[0].id, runs[1].id); const sessionId = runs[0].id;
  let session = await request(`/sessions/${sessionId}`, student.accessToken);
  await request(`/sessions/${sessionId}`, other.accessToken, undefined, 404);
  await request(`/sessions/${sessionId}/submit`, student.accessToken, {}, 400);
  await request('/attempts', student.accessToken, { taskId: task.id, questionIndex: 0, mode: 'EXAM', sessionId }, 400);
  checks.push('Concurrent starts reuse one session, ownership enforced, early answer and early submit blocked');
  const item = session.items[0]; const originalStartedAt = item.state.startedAt;
  const unit = session.unit;
  const answerStartedAt = Date.now() - (unit.readSec + unit.listenSec + unit.prepareSec) * 1000 - 100;
  await db.examSessionItem.update({ where: { id: item.id }, data: { state: { ...item.state, startedAt: answerStartedAt } } });
  session = await request(`/sessions/${sessionId}`, student.accessToken); assert.equal(session.clock.phase, 'answering'); assert.notEqual(originalStartedAt, session.items[0].state.startedAt);
  const answers = await Promise.all([request('/attempts', student.accessToken, { taskId: task.id, questionIndex: 0, mode: 'EXAM', sessionId }, 201), request('/attempts', student.accessToken, { taskId: task.id, questionIndex: 0, mode: 'EXAM', sessionId }, 201)]);
  assert.equal(answers[0].id, answers[1].id);
  const audio = fs.readFileSync('_codex_artifacts/speaking-integration/synthetic-english.wav');
  async function upload(expected) { const form = new FormData(); form.append('durationMs', '2000'); form.append('file', new Blob([audio], { type: 'audio/wav' }), 'completion.wav'); const response = await fetch(`${base}/recordings/attempts/${answers[0].id}`, { method: 'POST', headers: { Authorization: `Bearer ${student.accessToken}` }, body: form }); const data = await response.json(); assert.equal(response.status, expected, JSON.stringify(data)); return data; }
  const uploaded = await upload(201); await upload(400);
  session = await request(`/sessions/${sessionId}/advance`, student.accessToken, { itemId: item.id, questionIndex: 0 }, 201);
  assert.equal(session.unit.index, 1);
  await request(`/sessions/${sessionId}/advance`, student.accessToken, { itemId: item.id, questionIndex: 0 }, 400);
  await request('/attempts', student.accessToken, { taskId: task.id, questionIndex: 0, mode: 'EXAM', sessionId }, 400);
  session = await request(`/sessions/${sessionId}/advance`, student.accessToken, { itemId: item.id, questionIndex: 1, skip: true }, 201);
  assert.equal(session.currentItemId, null);
  session = await request(`/sessions/${sessionId}/submit`, student.accessToken, {}, 201); assert.equal(session.status, 'SUBMITTED');
  await request(`/sessions/${sessionId}/advance`, student.accessToken, { itemId: item.id, questionIndex: 1, skip: true }, 400);
  checks.push('Real recording upload, duplicate rejection, question locking, skipped answer and whole assessment submission');
  let score;
  for (let n = 0; n < 30; n++) { score = await request(`/recordings/${uploaded.id}`, student.accessToken); if (score.score) break; await new Promise((resolve) => setTimeout(resolve, 300)); }
  assert(score.score); const prompt = await db.attempt.findUnique({ where: { id: answers[0].id } }); assert(prompt.promptSnapshot.endsWith('First question?'));
  const stats = await request('/attempts/statistics', student.accessToken); assert.equal(stats.total, 0); assert.equal(stats.syntheticCount, 1);
  const results = await request(`/teaching/classes/${classroom.id}/results`, teacher.accessToken); assert.equal(results.total, 1);
  const csv = await request(`/teaching/classes/${classroom.id}/export`, teacher.accessToken); assert(csv.includes(student.email));
  checks.push('Scoring pipeline, current-question snapshot, learning statistics and real class CSV');
  await db.recording.update({ where: { id: uploaded.id }, data: { status: 'FAILED' } });
  await db.attempt.update({ where: { id: answers[0].id }, data: { status: 'FAILED' } });
  await request(`/recordings/${uploaded.id}/retry`, other.accessToken, {}, 404);
  await request(`/recordings/${uploaded.id}/retry`, student.accessToken, {}, 201);
  await request(`/recordings/${uploaded.id}/retry`, student.accessToken, {}, 400);
  checks.push('Failed scoring can be retried without rerecording, with ownership and duplicate checks');
  await request('/teaching/roles', admin.accessToken, { email: other.email, role: 'TEACHER' }, 200, 'PATCH');
  assert((await request('/teaching/classes', other.accessToken)).length === 0);
  await request('/teaching/roles', admin.accessToken, { email: admin.email, role: 'STUDENT' }, 400, 'PATCH');
  const expiring = await request('/sessions', other.accessToken, { examId: exam.id }, 201); await db.examSession.update({ where: { id: expiring.id }, data: { endsAt: new Date(Date.now() - 1000) } });
  assert.equal((await request(`/sessions/${expiring.id}`, other.accessToken)).status, 'EXPIRED');
  await request(`/sessions/${expiring.id}/submit`, other.accessToken, {}, 400);
  checks.push('Account role changes, self-demotion protection and server-enforced expiration');
  fs.writeFileSync('_codex_artifacts/ui-review/speaking-completion-checks.json', JSON.stringify({ checks, fixture: { studentEmail: student.email, teacherEmail: teacher.email, adminEmail: admin.email, password: 'CompletionTest123!', sessionId, classroomId: classroom.id, examId: exam.id, taskId: task.id } }, null, 2));
  console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
