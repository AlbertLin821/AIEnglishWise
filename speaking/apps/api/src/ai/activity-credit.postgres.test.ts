import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccountSecurityService } from '../auth/account-security.service.js';
import { AttemptAiService } from '../attempts/attempt-ai.module.js';
import { SessionsService } from '../exams/sessions.service.js';
import { RecordingsService } from '../recordings/recordings.service.js';
import { ScoringProcessor } from '../queue/scoring.processor.js';

// Use a disposable database: the application protects assessed student records from deletion.
const url = process.env.CREDIT_TEST_DATABASE_URL;
describe.skipIf(!url)('activity credits with PostgreSQL', () => {
  if (!url) return;
  const target = new URL(url);
  if (!['localhost','127.0.0.1'].includes(target.hostname) || !target.pathname.endsWith('_credit')) throw new Error('Use a disposable local *_credit database');
  const db = new PrismaService({ datasources: { db: { url } } });
  afterAll(() => db.$disconnect());

  it('shares three suggestions and one assessment across questions, workers and retries', async () => {
    const staff = new AccountSecurityService(db, {} as never);
    const account = (role: 'ADMIN'|'TEACHER'|'STUDENT') => db.user.create({ data: { name: role, role, email: randomUUID()+'@example.invalid', passwordHash: 'fixture' } });
    const [admin, teacher, student] = await Promise.all([account('ADMIN'), account('TEACHER'), account('STUDENT')]);
    const actor = { id: admin.id, role: 'ADMIN' } as never;
    const room = await db.speakingClass.create({ data: { name: 'Credit verification', teacherId: teacher.id } });
    const receipt = randomUUID();
    await Promise.all(Array.from({length: 4}, () => staff.grantClassCredits(actor, room.id, 2, receipt)));
    const balance = async () => (await staff.classBalance(actor, room.id))!.remaining;
    expect(await balance()).toBe(2);
    const exam = await db.exam.create({data:{name:'Activity verification',type:'IELTS',classId:room.id}});
    const task = await db.task.create({data:{examId:exam.id,taskType:'READ_ALOUD',order:1,title:'Read aloud',prompt:'Read.',timing:{},content:{}}});
    const model = { name: 'fixture', score: vi.fn(async () => ({provider:'fixture',model:'fixture',promptVersion:'v1',overall:80,dimensions:{},strengths:[],improvements:[],cafp:{revisions:[],overallEvaluation:'OK'}})) };
    const advice = new AttemptAiService(db, model as never);
    const sessions = new SessionsService(db);
    const queue = { add: vi.fn() };
    const uploads = new RecordingsService(db, {} as never, queue as never);
    const worker = new ScoringProcessor(db, {} as never, { emitToUser: vi.fn() } as never, model as never);
    for (const withAdvice of [true,false]) {
      const mode = withAdvice ? 'EXAM' : 'PRACTICE';
      const session = await db.examSession.create({data:{examId:exam.id,userId:student.id,classId:room.id,mode,status:'IN_PROGRESS'}});
      const recordings = await Promise.all([0,1].map(async questionIndex => {
        const attempt = await db.attempt.create({data:{taskId:task.id,userId:student.id,...(withAdvice?{sessionId:session.id}:{practiceActivityId:session.id}),classId:room.id,mode,questionIndex,promptSnapshot:'Read.',assessmentSnapshot:{taskType:'READ_ALOUD'}}});
        return db.recording.create({data:{attemptId:attempt.id,objectKey:randomUUID(),durationMs:5000,sizeBytes:1,mimeType:'audio/webm',transcript:{create:{text:'A recorded answer.',segments:[],provider:'fixture'}}}});
      }));
      if (withAdvice) {
        const call = (index: number, requestId: string) => advice.generate({id:student.id},recordings[index]!.attemptId,{requestId,kind:'advice'});
        model.score.mockRejectedValueOnce(new Error('temporary outage'));
        await expect(call(0,randomUUID())).rejects.toThrow();
        expect(await balance()).toBe(2);
        const firstId = randomUUID();
        await call(0,firstId);
        await Promise.all(Array.from({length:5},()=>call(0,firstId)));
        expect(await balance()).toBe(1);
        const responses = await Promise.allSettled([call(1,randomUUID()),call(0,randomUUID()),call(1,randomUUID())]);
        expect(responses.filter(r=>r.status==='fulfilled')).toHaveLength(2);
        expect((await advice.history({id:student.id},recordings[1]!.attemptId)).used.advice).toBe(3);
        await expect(call(0,randomUUID())).rejects.toThrow();
      }
      if (withAdvice) await Promise.all([sessions.submit(student.id,session.id),sessions.submit(student.id,session.id)]);
      else await Promise.all(recordings.map(row => uploads.requestScore(student.id,row.id,randomUUID())));
      expect(await db.recording.count({where:{id:{in:recordings.map(row=>row.id)},scoreRequestedAt:{not:null}}})).toBe(2);
      const process = (index:number) => worker.process({data:{recordingId:recordings[index]!.id}} as never);
      await process(0);
      expect(await balance()).toBe(1);
      await process(1);
      await Promise.all([process(0),process(1),process(1)]);
      expect(await db.score.count({where:{attempt:withAdvice?{sessionId:session.id}:{practiceActivityId:session.id}}})).toBe(2);
      expect(await balance()).toBe(withAdvice ? 1 : 0);
    }
  });
});
