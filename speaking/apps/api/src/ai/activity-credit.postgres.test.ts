import { SPEAKING_DA_LABELS } from '@speakingwise/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccountSecurityService } from '../auth/account-security.service.js';
import { AttemptAiService } from '../attempts/attempt-ai.module.js';
import { SessionsService } from '../exams/sessions.service.js';
import { PracticeScaffoldsService } from '../exams/practice-scaffolds.module.js';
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

  it('preserves legacy practice quotas and charges once for a multi-question SpeakWise exam', async () => {
    const staff = new AccountSecurityService(db);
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
      const mode = withAdvice ? 'PRACTICE' : 'EXAM';
      const session = await db.examSession.create({data:{examId:exam.id,userId:student.id,classId:room.id,mode,status:'IN_PROGRESS'}});
      const recordings = await Promise.all([0,1].map(async questionIndex => {
        const attempt = await db.attempt.create({data:{taskId:task.id,userId:student.id,...(withAdvice?{practiceActivityId:session.id}:{sessionId:session.id}),classId:room.id,mode,questionIndex,promptSnapshot:'Read.',assessmentSnapshot:{taskType:'READ_ALOUD',content:{text:'A recorded answer.'},rubricVersion:withAdvice?'cafp-v1':'speakwise-v3'}}});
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
      if (!withAdvice) await Promise.all([sessions.submit(student.id,session.id),sessions.submit(student.id,session.id)]);
      else await Promise.all(recordings.map(row => uploads.requestScore(student.id,row.id,randomUUID())));
      expect(await db.recording.count({where:{id:{in:recordings.map(row=>row.id)},scoreRequestedAt:{not:null}}})).toBe(2);
      const process = (index:number) => worker.process({data:{recordingId:recordings[index]!.id}} as never);
      await process(0);
      expect(await balance()).toBe(1);
      await process(1);
      await Promise.all([process(0),process(1),process(1)]);
      expect(await db.score.count({where:{attempt:withAdvice?{practiceActivityId:session.id}:{sessionId:session.id}}})).toBe(2);
      expect(await balance()).toBe(withAdvice ? 1 : 0);
      if (!withAdvice) {
        expect((await advice.history({id:student.id},recordings[0]!.attemptId)).speakWise).toMatchObject({match_percent:100,status:'matched'});
      }
    }
  });
  it('persists an immutable oral baseline and one private coaching state per retry',async()=>{
    const account = (role: 'TEACHER'|'STUDENT') => db.user.create({ data: { name: role, role, email: randomUUID()+'@example.invalid', passwordHash: 'fixture' } });
    const [teacher,student] = await Promise.all([account('TEACHER'),account('STUDENT')]);
    const room=await db.speakingClass.create({data:{name:'EFL test',teacherId:teacher.id,activityCredits:6}});
    const exam=await db.exam.create({data:{name:'EFL test',type:'TOEFL',classId:room.id}});
    const task=await db.task.create({data:{examId:exam.id,taskType:'EXPRESS_OPINION',order:1,title:'An opinion',prompt:'Tell classmates about AI.',timing:{},content:{}}});
    const generateJson=vi.fn(async(_system:string,payload:Record<string,unknown>)=>{
      const values=String(payload.answer).includes('finally')?[4,4,5,4]:[2,3,4,4];
      return {model:'fixture',provider:'fixture',result:{status:'scored',
        dynamic_assessment:{overall_summary:'先練習句型。',dimensions:Object.keys(SPEAKING_DA_LABELS).map(key=>({
          key,quote:'I think',score:values[0]===4 ? 4 : 3,
        }))},
        assessment:Object.fromEntries(['A','B','C','D'].map((k,i)=>[k,{score:values[i],quote:'I think',why_zh:'引證',hint_zh:'提示',hint_en:'hint',example_en:'___'}]))}};
    });
    const model={name:'fixture',generateJson};
    const worker=new ScoringProcessor(db,{} as never,{emitToUser:vi.fn()} as never,model as never);
    const service=new RecordingsService(db,{} as never,{add:vi.fn()} as never);
    const advice=new AttemptAiService(db,model as never);
    async function submit(text:string,question=task,questionVersion='first') {
      const session=await db.examSession.create({data:{examId:exam.id,userId:student.id,classId:room.id,mode:'PRACTICE',status:'IN_PROGRESS'}});
      const attempt=await db.attempt.create({data:{taskId:question.id,userId:student.id,classId:room.id,mode:'PRACTICE',practiceActivityId:session.id,
        promptSnapshot:question.prompt,assessmentSnapshot:{taskType:question.taskType,rubricVersion:'speakwise-v3',questionVersion}}});
      const recording=await db.recording.create({data:{attemptId:attempt.id,objectKey:randomUUID(),durationMs:5000,sizeBytes:1,mimeType:'audio/webm',transcript:{create:{text,segments:[],provider:'fixture'}}}});
      await expect(service.requestScore(student.id,recording.id,randomUUID())).rejects.toThrow('Confirm the transcript');
      await service.requestScore(student.id,recording.id,randomUUID(),true);
      await worker.process({data:{recordingId:recording.id}} as never);
      const view=await advice.history({id:student.id},attempt.id);
      const staff=await advice.history({id:teacher.id,role:'TEACHER'},attempt.id);
      const response=await service.findOne(student.id,recording.id);
      expect(response.practiceActivityId).toBe(session.id);
      return {attempt,student:view.speakWise,staff:staff.speakWise,score:response.score};
    }
    const first=await submit('I think AI is useful.');
    expect(first.student).toMatchObject({status:'scored',total:13,baseline:true});
    const second=await submit('I think AI helps me.');
    expect(second.student).toMatchObject({status:'ready',dynamicAssessment:{overall_summary:'先練習句型。'}});
    expect(second.staff).toMatchObject({total:13,round:1});
    expect(second.score?.overall).toBeNull();
    expect(JSON.stringify(second.score)).not.toMatch(/privateTurn|evidence|scores|focus|level|task_key/);
    const last=await submit('I think I finally have a good example.');
    expect(last.student).toMatchObject({status:'independent',total:17});
    const baseline=await db.speakingBaseline.findUniqueOrThrow({where:{userId:student.id}});
    expect(baseline).toMatchObject({attemptId:first.attempt.id,scores:{A:2,B:3,C:4,D:4}});
    await db.classMember.create({data:{classId:room.id,userId:student.id}});
    const next=await db.task.create({data:{examId:exam.id,taskType:'EXPRESS_OPINION',order:2,title:'School lunch',prompt:'What do you think of school lunches?',timing:{},content:{}}});
    const preview=new PracticeScaffoldsService(db);
    const open=(ask=false)=>preview.state(student,next.id,0,ask);
    await expect(open(true)).rejects.toThrow('Task not found');
    await db.examPublication.create({data:{examId:exam.id,classId:room.id,active:true}});
    const planned = await open();
    expect(planned).toMatchObject({canPreview:false,result:{status:'ready',dynamicAssessment:{
      overall_summary:expect.stringContaining('先練習句型。'),
      dimensions:last.student?.dynamicAssessment?.dimensions.map(({key,score,quote})=>({key,score,quote})),
    }}});
    expect(JSON.stringify(planned)).not.toMatch(/afterRetry|selfCheck|scores|last_score|task_key|focus|level/);
    await expect(open(true)).rejects.toThrow('cannot be previewed');
    const { createHash } = await import('node:crypto');
    const { taskUnits } = await import('@speakingwise/shared');
    const { taskType,prompt,content,teacherReference } = next;
    const version=createHash('sha256').update(JSON.stringify({taskType,prompt,content,teacherReference,unit:taskUnits(next)[0]})).digest('hex');
    const retried=await submit('I think school lunches are good.',next,version);
    expect(retried.student).toMatchObject({status:'ready',round:1});
    await expect(open(true)).rejects.toThrow('cannot be previewed');
    expect(await open()).toMatchObject({canPreview:false,result:{status:'ready',round:1}});
  });

  it('accepts an authorized ABCD review as the first baseline without overwriting the original or regrading a retry',async()=>{
    const account = (role: 'TEACHER'|'STUDENT') => db.user.create({data:{name:role,role,email:randomUUID()+'@example.invalid',passwordHash:'fixture'}});
    const [teacher,student,other]=await Promise.all([account('TEACHER'),account('STUDENT'),account('TEACHER')]);
    const room=await db.speakingClass.create({data:{name:'Review',teacherId:teacher.id,activityCredits:1}});
    const exam=await db.exam.create({data:{name:'Review',type:'TOEFL',classId:room.id}});
    const task=await db.task.create({data:{examId:exam.id,taskType:'EXPRESS_OPINION',order:1,title:'Review',prompt:'Describe AI.',timing:{},content:{}}});
    const attempt=await db.attempt.create({data:{taskId:task.id,userId:student.id,classId:room.id,mode:'PRACTICE',promptSnapshot:task.prompt,
      assessmentSnapshot:{taskType:task.taskType,rubricVersion:'speakwise-v3'}}});
    const recording=await db.recording.create({data:{attemptId:attempt.id,objectKey:randomUUID(),durationMs:5000,sizeBytes:1,mimeType:'audio/webm',
      scoreRequestedAt:new Date(),transcript:{create:{text:'I think',segments:[],provider:'fixture'}}}});
    const generateJson=vi.fn(async()=>({provider:'fixture',model:'fixture',result:{status:'review',reason_zh:'Please verify the recording.'}}));
    const worker=new ScoringProcessor(db,{} as never,{emitToUser:vi.fn()} as never,{generateJson} as never);
    const run=()=>worker.process({data:{recordingId:recording.id}} as never);
    await run();
    expect(await db.speakingBaseline.findUnique({where:{userId:student.id}})).toBeNull();
    const service=new AttemptAiService(db,{} as never);
    const body={requestId:randomUUID(),reason:'Verified against the original audio.',dimensions:{A:0,B:2,C:3,D:5}};
    await expect(service.review(other,attempt.id,body)).rejects.toThrow();
    await expect(service.review(student,attempt.id,body)).rejects.toThrow();
    const approved=await service.review(teacher,attempt.id,body);
    expect(approved.overall).toBe(10);
    expect((await service.review(teacher,attempt.id,body)).id).toBe(approved.id);
    await service.review(teacher,attempt.id,{...body,requestId:randomUUID(),dimensions:{A:1,B:3,C:3,D:4}});
    expect(await db.speakingBaseline.findUnique({where:{userId:student.id}})).toMatchObject({attemptId:attempt.id,scores:body.dimensions});
    await run();
    expect(generateJson).toHaveBeenCalledTimes(1);
    const raw=await db.score.findUniqueOrThrow({where:{attemptId:attempt.id}});
    expect(raw).toMatchObject({overall:null,details:{gradedTranscript:'I think',speakWise:{status:'review'}}});
    expect((await db.speakingClass.findUniqueOrThrow({where:{id:room.id}})).activityCredits).toBe(1);
  });
});
