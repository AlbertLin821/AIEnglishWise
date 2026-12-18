const assert = require('node:assert/strict');
const path = require('node:path');
// Run against a freshly migrated, disposable local efl_test database after npm run build.
// This script creates sample classes and sessions. No role or model keys are needed.
const url = new URL(process.env.EFL_TEST_URL || '');
assert.ok(['postgresql:', 'postgres:'].includes(url.protocol));
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
assert.equal(url.pathname, '/efl_test');
assert.equal(url.search, '');
process.env.DB_URL = process.env.DATABASE_URL = url.href;
process.env.NODE_ENV = 'test';
const dir = path.resolve(__dirname, '../dist/src');
const { PrismaService } = require(dir + '/prisma/prisma.service.js');
const { ExamsService } = require(dir + '/exams/exams.service.js');
const { PracticeActivitiesService } = require(dir + '/writing/practice-activities.service.js');
const { ScoringService } = require(dir + '/scoring/scoring.service.js');
const { WritingPracticeService } = require(dir + '/writing/writing-practice.service.js');
const { randomUUID } = require('node:crypto');

process.env.GRADING_ROLE = 'api';
process.env.OPENAI_API_KEY = 'test';
process.env.OPENAI_BASE_URL = 'http://localhost:1';
process.env.NKUST_AI_API_KEY = '';
let next,
  fail = false;
globalThis.fetch = async (url, { body }) => {
  assert.ok(url.startsWith('http://localhost:1/'));
  if (fail) throw Error('AI unavailable');
  const request = JSON.parse(body);
  const x = JSON.parse(request.messages[1].content);
  const item = x.level
    ? {
        status: 'ok',
        hint_zh: (x.answer ? '重寫' : '規劃') + x.level,
        hint_en: 'Can your teacher choose?',
        quote: x.answer || '',
        cue_en: x.level === 'L3' ? 'Could I ___?' : x.level === 'L2' ? 'Would it be possible' : '',
        check_zh: '重答後' + x.level,
        check_en: 'Good?',
      }
    : next === 'review'
      ? { status: 'review', reason_zh: '確認', assessment: null }
      : {
          status: 'scored',
          assessment: Object.fromEntries(
            Object.entries(next).map(([k, score]) => [
              k,
              { score, why_zh: '理由', quote: x.answer, hint_zh: '引導', hint_en: 'tip', example_en: 'Would ___' },
            ]),
          ),
        };
  return Response.json({
    model: 'fixture',
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(item) } }],
  });
};
const db = new PrismaService();
const grading = new ScoringService(db, { get: () => undefined });
const exams = new ExamsService(db, { scoreSubmittedSession: async () => {} });
const srv = new PracticeActivitiesService(db);
const advice = new WritingPracticeService(db, grading, srv);
const id = randomUUID();
async function run() {
  const actor = await db.teacher.create({
    data: { name: 'Local', email: id + '@example.invalid', role: 'admin', passwordHash: 'none' },
  });
  const room = await db.class.create({ data: { name: 'Local', createdBy: actor.id, activityCredits: 10 } });
  const st = await db.student.create({
    data: { name: 'Local', studentId: id, classes: { create: { classId: room.id } } },
  });
  async function make(kind, n = 2) {
    return db.exam.create({
      data: {
        createdBy: actor.id,
        title: 'EFL ' + kind,
        kind,
        maxRuns: 4,
        timeLimit: 30,
        status: 'published',
        startTime: new Date(Date.now() - 1000),
        endTime: new Date(Date.now() + 7200000),
        examClasses: { create: { classId: room.id } },
        questions: {
          create: Array.from({ length: n }, (_, i) => ({
            type: 'email_writing',
            orderNum: i + 1,
            timeLimit: 15,
            content: 'Ask your professor for more time on the class project ' + (i + 1),
          })),
        },
      },
    });
  }
  const p = await make('practice', 3);
  const start = await exams.startPracticeSession(st.id, p.id);
  const sid = start.session.id;
  const [a, b, c] = start.questions.map((q) => q.id);
  const view = () => srv.activities(sid, st.id);
  assert.equal((await view()).policy, 'efl-v2');
  await assert.rejects(() => srv.activities(sid, st.id + 99));
  await assert.rejects(() => srv.preview(sid, st.id, a));
  await assert.rejects(() => advice.aiRevision(sid, st.id, a, 'Hello', randomUUID()));
  async function submit(q, answer) {
    await exams.submitAnswer(sid, st.id, q, answer);
    return srv.complete(sid, st.id, q, answer);
  }
  next = { A: 4, B: 3, C: 5, D: 2 };
  const first = await submit(a, 'Please grant an extension because I have lost my notes.');
  assert.deepEqual(first.baseline, next);
  assert.equal(first.current, 1);
  await assert.rejects(() => exams.submitAnswer(sid, st.id, a, 'edited'));
  await assert.rejects(() => exams.submitExam(sid, st.id, []));
  await assert.rejects(() => srv.preview(sid, st.id, c));
  let state = await srv.preview(sid, st.id, b);
  assert.equal(state.items[1].round, 0);
  assert.ok(state.items[1].student);
  assert.equal(state.items[1].focus, undefined);
  assert.equal(state.items[1].level, undefined);
  assert.equal(state.items[1].selfCheck, undefined);
  state = await submit(b, 'Approve this today.');
  assert.equal(state.items[1].status, 'ready');
  assert.equal(state.items[1].student.cue_en, 'Would it be possible');
  assert.equal(state.items[1].selfCheck.check_zh, '重答後L2');
  next = { ...next, D: 3 };
  state = await submit(b, 'Is Friday OK?');
  assert.equal(state.items[1].student.cue_en, '');
  assert.equal(state.items[1].student.hint_zh, '重寫L1');
  assert.equal(state.items[1].selfCheck.check_zh, '重答後L2');
  assert.equal(state.items[1].scores, undefined);
  assert.equal(JSON.stringify(state).includes('next_state'), false);
  next = { A: 4, B: 4, C: 5, D: 4 };
  state = await submit(b, 'Would it be possible to submit this by Friday?');
  assert.equal(state.current, 2);
  assert.equal(state.items[1].selfCheck.check_zh, '重答後L1');
  fail = true;
  await assert.rejects(() => submit(c, 'A different request.'), /評分/);
  fail = false;
  assert.equal((await view()).items[2].status, 'new');
  next = { A: 3, B: 4, C: 3, D: 4 };
  state = await submit(c, 'This is a request.');
  state = await submit(c, 'This is a request.');
  assert.equal(state.items[2].status, 'review');
  const teacherRows = () => exams.getResults(actor, room.id, p.id);
  assert.deepEqual((await teacherRows())[0].eflTrails, [{ questionId: c }]);
  await assert.rejects(() => srv.decide(sid, { id: actor.id + 1, role: 'teacher' }, c, 'skip', next));
  const t = await srv.review(sid, actor);
  assert.equal(t.items[1].history.length, 4);
  state = await srv.decide(sid, actor, c, 'Returned for another attempt');
  assert.equal(state.items[2].status, 'retest');
  assert.deepEqual((await teacherRows())[0].eflTrails, []);
  next = 'review';
  state = await submit(c, 'Can I have Friday off?');
  assert.equal(state.items[2].status, 'review');
  state = await srv.decide(sid, actor, c, 'Reviewed', { A: 4, B: 4, C: 4, D: 4 });
  assert.equal(state.current, 3);
  await exams.submitExam(sid, st.id, [{ questionId: a, content: 'overwrite!' }]);
  assert.notEqual((await db.answer.findFirst({ where: { sessionId: sid, questionId: a } })).content, 'overwrite!');
  console.log('Practice: isolated pretest, preview, retry, fade, independent, review/retest, lock, submit OK');
  const official = await make('assessment');
  const start2 = await exams.startSession(st.id, official.id);
  const sid2 = start2.session.id;
  await exams.submitAnswer(sid2, st.id, start2.questions[0].id, 'Teacher, I would like to ask for more time.');
  await exams.submitExam(sid2, st.id, []);
  next = { A: 4, B: 4, C: 5, D: 5 };
  await grading.scoreSubmittedSession(sid2);
  const rows = await db.answer.findMany({ where: { sessionId: sid2 }, orderBy: { questionId: 'asc' } });
  await grading.gradeWritingAnswersBatch([{ sessionId: sid2, answerIds: [rows[0].id] }]);
  const completed = await db.answer.findMany({ where: { sessionId: sid2 }, orderBy: { questionId: 'asc' } });
  assert.equal(Number(completed[0].aiScore), 90);
  assert.deepEqual(completed[0].rubricSubscores, next);
  assert.equal(completed[1].aiModel, 'efl-v2:retest');
  assert.equal(completed[1].aiScore, null);
  assert.equal((await db.examSession.findUnique({ where: { id: sid2 } })).status, 'graded');
  assert.equal((await db.writingBaseline.findUnique({ where: { studentId: st.id } })).sessionId, sid);
  await assert.rejects(() => srv.decide(sid2, actor, completed[1].questionId, 'No response', next));
  const exam3 = await make('assessment', 1);
  const start3 = await exams.startSession(st.id, exam3.id);
  const sid3 = start3.session.id;
  const q3 = start3.questions[0].id;
  await exams.submitAnswer(sid3, st.id, q3, 'May I submit my work tomorrow?');
  await exams.submitExam(sid3, st.id, []);
  next = 'review';
  await grading.scoreSubmittedSession(sid3);
  const row = () =>
    db.answer.findUniqueOrThrow({ where: { sessionId_questionId: { sessionId: sid3, questionId: q3 } } });
  await grading.gradeWritingAnswersBatch([{ sessionId: sid3, answerIds: [(await row()).id] }]);
  assert.equal((await row()).aiScore, null);
  assert.equal((await row()).aiModel, 'efl-v2:review');
  const scores = { A: 4, B: 2, C: 4, D: 4 };
  await assert.rejects(() => srv.decide(sid3, actor, q3, 'Bad mark', { ...scores, B: -1 }));
  await srv.decide(sid3, actor, q3, 'Checked against the rubric', scores);
  await assert.rejects(() => srv.decide(sid3, actor, q3, 'Second edit', scores));
  assert.equal(Number((await row()).aiScore), 70);
  assert.equal((await row()).aiModel, 'efl-v2:teacher');
  assert.equal((await db.writingBaseline.findUnique({ where: { studentId: st.id } })).sessionId, sid);
  console.log('Assessment: teacher approval, immutable marks OK');
  console.log('Assessment: ABCD score + evidence, no zero for blanks, baseline frozen OK');
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    grading.onModuleDestroy();
    await db.onModuleDestroy();
  });
