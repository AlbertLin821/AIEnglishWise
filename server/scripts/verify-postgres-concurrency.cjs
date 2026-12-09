const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaService } = require('../dist/src/prisma/prisma.service');
const { WritingPracticeService } = require('../dist/src/writing/writing-practice.service');

async function main() {
  const url = new URL(process.env.DATABASE_URL);
  assert(['127.0.0.1', 'localhost'].includes(url.hostname), 'Use an isolated local PostgreSQL database');
  assert(url.pathname.endsWith('_credit'), 'Use a disposable local *_credit database. Version history is immutable.');
  const db = new PrismaService();
  let teacher, student, session;
  let calls = 0;
  let release, entered;
  let ready = new Promise(r => entered = r);
  let mode = 'hold';
  const ai = { scoreAI: async () => {
    calls++;
    if (mode === 'fail') throw new Error('synthetic failure');
    if (mode === 'hold') { entered(); await new Promise(r => release = r); }
    return { feedback: 'EN: Add detail. VI: Thêm chi tiết.', model: 'synthetic' };
  }};
  const service = new WritingPracticeService(db, ai);
  try {
    teacher = await db.teacher.create({ data: { email: `${randomUUID()}@example.invalid`, name: 'Verification', passwordHash: 'not-a-login', aiCredits: 1 } });
    student = await db.student.create({ data: { studentId: randomUUID(), name: 'Synthetic', accountKey: randomUUID() } });
    const { TeachersService } = require('../dist/src/teachers/teachers.service');
    const admin = await db.teacher.create({data:{email:randomUUID()+'@example.invalid',name:'Admin',role:'admin',passwordHash:'fixture'}});
    const classroom = await db.class.create({data:{name:'Billing verification',createdBy:teacher.id}});
    const grants = new TeachersService(db);
    const grantId = randomUUID();
    await Promise.all(Array.from({length:4}, () => grants.grantClassCredits(admin.id,classroom.id,2,grantId)));
    const balance = async () => (await grants.classBalance(classroom.id)).remaining;
    assert.equal(await balance(),2);
    const exam = await db.exam.create({ data: { title: 'Concurrency verification', kind: 'practice', timeLimit: 60, startTime: new Date(), endTime: new Date(Date.now()+3600000), createdBy: teacher.id, aiSettings: { revisionLimit: 3, feedbackLanguage: 'en-vi', revisionPrompts: ['', ''], scorePrompt: '' } } });
    const question = await db.question.create({ data: { examId: exam.id, orderNum: 1, type: 'essay_writing', content: 'Synthetic task' } });
    const other = await db.question.create({ data: { examId: exam.id, orderNum: 2, type: 'essay_writing', content: 'Another task' } });
    session = await db.examSession.create({ data: { examId: exam.id, studentId: student.id, classId:classroom.id, status: 'in_progress' } });
    const send = (id, content = 'Synthetic draft', q = question.id) => service.aiRevision(session.id, student.id, q, content, id);
    const requestId = randomUUID();
    const first = send(requestId);
    await ready;
    const competing = await Promise.allSettled(Array.from({length: 20}, () => send(randomUUID())));
    assert(competing.every(r => r.status === 'rejected' && r.reason.getStatus() === 409));
    const replays = await Promise.all(Array.from({length: 10}, () => send(requestId)));
    assert(replays.every(r => r.status === 'pending'));
    assert.equal(calls, 1);
    release();
    const result = await first;
    assert.equal(await balance(),1);
    assert.equal((await send(requestId)).id, result.id);
    await assert.rejects(send(requestId, 'Changed'), /內容不同/);
    mode = 'fail';
    await assert.rejects(send(randomUUID()), /未扣除次數/);
    assert.equal((await service.revisionState(session.id, student.id, question.id)).used, 1);
    mode = 'success';
    assert.equal((await send(randomUUID(), 'Second question', other.id)).round, 2);
    assert.equal((await send(randomUUID())).round,3);
    await assert.rejects(send(randomUUID()), /次數已用完/);
    assert.equal(await db.aiUsageLog.count({where:{sessionId:session.id}}), 3);
    assert.equal((await service.revisionState(session.id, student.id, question.id)).used, 3);
    const { chargeWritingActivity } = require('../dist/src/teachers/ai-credits');
    await Promise.all(Array.from({length: 10}, () => db.$transaction(tx => chargeWritingActivity(tx, session.id, teacher.id))));
    assert.equal((await db.teacher.findUniqueOrThrow({where:{id:teacher.id}})).aiCredits, 1);
    assert.equal((await db.$queryRaw`SELECT count(*)::int AS n FROM writing_activity_charges WHERE session_id=${session.id}`)[0].n, 1);
    assert.equal(await balance(),1);
    const { ScoringService } = require('../dist/src/scoring/scoring.service');
    const scorer = new ScoringService(db,{get:()=>undefined});
    scorer.gradeWritingByLanguage = async sessions => ({
      parsed:sessions.map(paper => ({sessionId:paper.sessionId,items:paper.items.map(item => ({answerId:item.answerId,aiScore:80,aiFeedback:'Fixture feedback.'}))})),
      models:new Map(sessions.flatMap(paper=>paper.items.map(item=>[item.answerId,'fixture'])))
    });
    const { ExamsService } = require('../dist/src/exams/exams.service');
    for (const paper of [session, await db.examSession.create({data:{studentId:student.id,classId:classroom.id,examId:exam.id,attemptNo:2,status:'in_progress'}})]) {
      let queued = 0;
      const exams = new ExamsService(db,{scoreSubmittedSession:async () => { queued++; }});
      const answers = [question,other].map(q=>({questionId:q.id,content:'Final draft'}));
      const submissions = await Promise.allSettled([exams.submitExam(paper.id,student.id,answers),exams.submitExam(paper.id,student.id,answers)]);
      assert.equal(submissions.filter(row=>row.status==='fulfilled').length,1);
      assert.equal(queued,1);
      const items = await Promise.all([question,other].map(q=>db.answer.upsert({where:{sessionId_questionId:{sessionId:paper.id,questionId:q.id}},create:{sessionId:paper.id,questionId:q.id,content:'Second draft'},update:{}})));
      const jobs=[{sessionId:paper.id,answerIds:items.map(a=>a.id),estimatedChars:100}];
      await Promise.all([scorer.gradeWritingAnswersBatch(jobs),scorer.gradeWritingAnswersBatch(jobs)]);
      assert.equal(await db.answer.count({where:{sessionId:paper.id,aiScore:80}}),2);
      assert.equal(await balance(),paper.id===session.id?1:0);
    }
    console.log('PASS: real PostgreSQL; 20 competing requests, 10 identical retries, cached replay, altered replay rejection, failure recovery, three shared rounds, two papers graded, duplicate submissions, exactly one class credit per paper');
  } finally {
    await db.onModuleDestroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
