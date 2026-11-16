const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaService } = require('../dist/src/prisma/prisma.service');
const { WritingPracticeService } = require('../dist/src/writing/writing-practice.service');

async function main() {
  const url = new URL(process.env.DATABASE_URL);
  assert(['127.0.0.1', 'localhost'].includes(url.hostname), 'Use an isolated local PostgreSQL database');
  const db = new PrismaService();
  let teacher, student;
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
    teacher = await db.teacher.create({ data: { email: `${randomUUID()}@example.invalid`, name: 'Verification', passwordHash: 'not-a-login' } });
    student = await db.student.create({ data: { studentId: randomUUID(), name: 'Synthetic' } });
    const exam = await db.exam.create({ data: { title: 'Concurrency verification', kind: 'practice', timeLimit: 60, startTime: new Date(), endTime: new Date(Date.now()+3600000), createdBy: teacher.id, aiSettings: { revisionLimit: 2, feedbackLanguage: 'en-vi', revisionPrompts: ['', ''], scorePrompt: '' } } });
    const question = await db.question.create({ data: { examId: exam.id, orderNum: 1, type: 'essay_writing', content: 'Synthetic task' } });
    const session = await db.examSession.create({ data: { examId: exam.id, studentId: student.id, status: 'in_progress' } });
    const send = (id, content = 'Synthetic draft') => service.aiRevision(session.id, student.id, question.id, content, id);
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
    assert.equal((await send(requestId)).id, result.id);
    await assert.rejects(send(requestId, 'Changed'), /內容不同/);
    mode = 'fail';
    await assert.rejects(send(randomUUID()), /synthetic failure/);
    assert.equal((await service.revisionState(session.id, student.id, question.id)).used, 1);
    mode = 'success';
    assert.equal((await send(randomUUID())).round, 2);
    await assert.rejects(send(randomUUID()), /次數已用完/);
    assert.equal(await db.aiUsageLog.count({where:{sessionId:session.id}}), 2);
    assert.equal((await service.revisionState(session.id, student.id, question.id)).used, 2);
    console.log('PASS: real PostgreSQL; 20 competing requests, 10 identical retries, cached replay, altered replay rejection, failure recovery, two-round quota, exactly two usage logs');
  } finally {
    if (student) await db.student.delete({where:{id:student.id}});
    if (teacher) { await db.exam.deleteMany({where:{createdBy:teacher.id}}); await db.teacher.delete({where:{id:teacher.id}}); }
    await db.onModuleDestroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
