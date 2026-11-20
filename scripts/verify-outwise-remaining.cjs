const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{pathToFileURL}=require('node:url');
require('../server/node_modules/reflect-metadata');
const dotenv=require('../server/node_modules/dotenv'),bcrypt=require('../server/node_modules/bcryptjs');
const {PrismaClient:WritingClient}=require('../server/node_modules/@prisma/client'),{PrismaPg}=require('../server/node_modules/@prisma/adapter-pg'),{Pool}=require('../server/node_modules/pg');
const {PrismaClient:SpeakingClient}=require('../speaking/apps/api/node_modules/@prisma/client');
const {deleteWritingFixtures,deleteSpeakingFixtures}=require('./test-fixture-cleanup.cjs');
const root=path.resolve(__dirname,'..'),we=dotenv.parse(fs.readFileSync(path.join(root,'server/.env'))),se=dotenv.parse(fs.readFileSync(path.join(root,'speaking/.env')));
const wu=we.DB_URL||we.DATABASE_URL,su=se.DATABASE_URL;
for(const [value,name] of [[wu,'writewise_ui_development'],[su,'speakingwise']]){const parsed=new URL(value);assert(['localhost','127.0.0.1'].includes(parsed.hostname)&&parsed.pathname==='/'+name);}
const pool=new Pool({connectionString:wu}),w=new WritingClient({adapter:new PrismaPg(pool)}),s=new SpeakingClient({datasources:{db:{url:su}}});
const tag=`remaining-${Date.now()}`,password=`Qa!${randomUUID()}`,usersW=[],usersS=[],classesW=[],classesS=[],examsW=[],examsS=[],checks=[];
const output=path.join(root,'_codex_artifacts/remaining-20261120');fs.mkdirSync(output,{recursive:true});
let imageFile,mediaStorage;
async function api(platform,route,token,method='GET',body,status=200){
 const response=await fetch(`http://127.0.0.1:${platform==='w'?3000:3002}/api${route}`,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body&&!(body instanceof FormData)?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)});
 const raw=await response.text(),safe=raw.replace(/"(?:accessToken|refreshToken)":"[^"]*"/g,'"token":"[redacted]"');assert((Array.isArray(status)?status:[status]).includes(response.status),`${platform} ${method} ${route}: ${response.status} ${safe.slice(0,350)}`);
 return response.headers.get('content-type')?.includes('json')?JSON.parse(raw):raw;
}
async function check(name,fn){await fn();checks.push(name);console.log(`PASS ${name}`);}
function wave(seconds=1.5){const rate=16000,n=Math.round(seconds*rate),bytes=Buffer.alloc(44+n*2);bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)bytes.writeInt16LE(Math.round(Math.sin(i/rate*440*Math.PI*2)*5000),44+i*2);return bytes;}
async function main(){
 const hash=await bcrypt.hash(password,4);
 for(const role of ['admin','teacher','teacher'])usersW.push(await w.teacher.create({data:{email:`${tag}-w${usersW.length}@example.com`,name:`UI FIXTURE ${role}`,role,passwordHash:hash}}));
 for(let i=0;i<2;i++)classesW.push(await w.class.create({data:{name:`UI FIXTURE 班級 ${i}`,createdBy:usersW[0].id,teachers:{create:{teacherId:usersW[i+1].id,role:'owner'}}}}));
 const studentW=await w.student.create({data:{studentId:tag,accountKey:tag,name:'UI FIXTURE 新功能學生',passwordHash:hash,classes:{create:classesW.map(row=>({classId:row.id}))}}});
 const wt=[];for(const user of usersW)wt.push((await api('w','/auth/login',null,'POST',{email:user.email,password},201)).accessToken);
 const st=(await api('w','/auth/student/verify',null,'POST',{studentId:tag,password},201)).accessToken;
 let wx,q,first;
 await check('Writing student preference is private and validated',async()=>{
  await api('w','/auth/student/feedback-preference',wt[1],'GET',undefined,403);
  await api('w','/auth/student/feedback-preference',st,'POST',{feedbackLanguage:'en'},201);
  assert.equal((await api('w','/auth/student/feedback-preference',st)).feedbackLanguage,'en');
  await api('w','/auth/student/feedback-preference',st,'POST',{feedbackLanguage:'invalid'},400);
 });
 await check('Writing private teacher editing, folders and atomic publication snapshot',async()=>{
  wx=await api('w','/exams',wt[0],'POST',{title:`UI FIXTURE ${tag}`,classIds:[classesW[0].id],schoolName:'NKUST fixture',folderName:'Final review',kind:'practice',timeLimit:30,maxRuns:3,startTime:new Date(Date.now()-60000).toISOString(),endTime:new Date(Date.now()+86400000).toISOString()},201);examsW.push(wx.id);
  q=await api('w',`/questions/exam/${wx.id}`,wt[1],'POST',{type:'essay_writing',content:'Describe a place you enjoy.',orderNum:1,timeLimit:30},201);
  await api('w',`/question-materials/${q.id}`,wt[1],'PUT',{exampleZh:'我喜歡圖書館。',explanations:[{sentence:'I like the library.',explanation:'說明喜歡的地點。'}],version:0});
  await api('w',`/exams/${wx.id}`,wt[2],'PUT',{title:'Cross-class overwrite'},403);
  await api('w',`/exams/${wx.id}/publish`,wt[1],'POST',undefined,201);
  const version=await w.examPublicationVersion.findFirst({where:{examId:wx.id},orderBy:{version:'desc'}});assert(version&&version.content.questions[0].learningMaterial.exampleZh==='我喜歡圖書館。');
  first=await api('w',`/exams/${wx.id}/runs`,st,'POST',{requestId:randomUUID(),classId:classesW[0].id},201);
  first=first.session;
  assert.equal((await w.examSession.findUniqueOrThrow({where:{id:first.id}})).aiSettingsSnapshot.feedbackLanguage,'en');
 });
 await check('Writing published teacher language and learning material do not rewrite started runs',async()=>{
  await api('w',`/question-materials/${q.id}?sessionId=${first.id}`,st,'GET',undefined,403);
  await api('w',`/question-materials/${q.id}`,wt[1],'PUT',{exampleZh:'修改後的範例。',explanations:[],version:1});
  await api('w',`/exams/${wx.id}`,wt[1],'PUT',{aiSettings:{...require('../server/dist/src/writing/ai-settings').DEFAULT_AI_SETTINGS,feedbackLanguage:'zh-TW',feedbackLanguagePolicy:'teacher'}});
  assert.equal((await w.examSession.findUniqueOrThrow({where:{id:first.id}})).aiSettingsSnapshot.feedbackLanguage,'en');
  await w.examSession.update({where:{id:first.id},data:{status:'graded',submittedAt:new Date()}});
  assert.equal((await api('w',`/question-materials/${q.id}?sessionId=${first.id}`,st)).exampleZh,'我喜歡圖書館。');
  const next=await api('w',`/exams/${wx.id}/runs`,st,'POST',{requestId:randomUUID(),classId:classesW[0].id},201);
  assert.equal((await w.examSession.findUniqueOrThrow({where:{id:next.session.id}})).aiSettingsSnapshot.feedbackLanguage,'zh-TW');
 });
 await check('Writing shared papers are read-only for teachers lacking any assigned class',async()=>{
  await api('w',`/exams/${wx.id}`,wt[0],'PUT',{classIds:classesW.map(row=>row.id)});
  assert.equal((await api('w',`/exams/${wx.id}`,wt[1])).canManage,false);
  assert.equal((await api('w','/dashboard/stats',wt[2])).totalSubmissions,0);
  await api('w',`/questions/${q.id}`,wt[1],'PUT',{content:'Unauthorized shared change'},403);
  await api('w',`/exams/${wx.id}`,wt[0],'PUT',{classIds:[classesW[0].id]});
 });
 await check('Writing image URLs reject anonymous and foreign classes, including static-path variants',async()=>{
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const image=await api('w','/questions/image',wt[1],'POST',{examId:wx.id,fileName:'fixture.png',mimeType:'image/png',data:png},201);imageFile=path.join(root,'server/uploads/questions',image.imageUrl.split('/').at(-1));
  await api('w',`/questions/${q.id}`,wt[1],'PUT',{imageUrl:image.imageUrl});
  const route=image.imageUrl.replace(/^\/api/,'');await api('w',route,null,'GET',undefined,401);await api('w',route,wt[2],'GET',undefined,404);
  const owned=await fetch('http://127.0.0.1:3000'+image.imageUrl,{headers:{Authorization:`Bearer ${wt[1]}`}});assert.equal(owned.status,200);assert.match(owned.headers.get('cache-control'),/private/);
  await api('w',route.replace('/uploads/questions/','/uploads//questions/'),null,'GET',undefined,404);
  await api('w',`/questions/exam/${wx.id}`,wt[2],'POST',{contentHtml:`<img src="${image.imageUrl}">`,type:'essay_writing',orderNum:2},403);
 });
 await check('Writing copy destinations, lineage and concurrent retries remain separate',async()=>{
  const body={classIds:[classesW[1].id],schoolName:'Target school',folderName:'Target folder',requestId:randomUUID()};
  const copied=await Promise.all([api('w',`/exams/${wx.id}/copy`,wt[0],'POST',body,201),api('w',`/exams/${wx.id}/copy`,wt[0],'POST',body,201)]);assert.equal(copied[0].id,copied[1].id);examsW.push(copied[0].id);assert.equal(copied[0].sourceExamId,wx.id);assert.equal(await w.examSession.count({where:{examId:copied[0].id}}),0);
  await api('w',`/exams/${wx.id}/copy`,wt[1],'POST',body,403);
 });
 await check('Writing current/all/attempt filters and history deletion guards',async()=>{
  const current=await api('w',`/exams/results?classId=${classesW[0].id}&examId=${wx.id}&history=current`,wt[1]);const all=await api('w',`/exams/results?classId=${classesW[0].id}&examId=${wx.id}&history=all`,wt[1]);assert.equal(current.length,1);assert.equal(all.length,2);
  const old=await api('w',`/exams/results?classId=${classesW[0].id}&examId=${wx.id}&attemptNo=1`,wt[1]);assert.equal(old[0].id,first.id);
  await assert.rejects(w.exam.delete({where:{id:wx.id}}),error=>error.code==='P2003');
 });
 await check('Writing semantic analysis freezes inputs, validates evidence, retries once and hides embeddings',async()=>{
  const original='I like the library.',revised='I enjoy the quiet library.';
  await w.answer.upsert({where:{sessionId_questionId:{sessionId:first.id,questionId:q.id}},create:{sessionId:first.id,questionId:q.id,content:original},update:{content:original}});
  await w.answer.update({where:{sessionId_questionId:{sessionId:first.id,questionId:q.id}},data:{content:revised}});
  const versions=await w.writingSnapshot.findMany({where:{sessionId:first.id,questionId:q.id,serverRecorded:true},orderBy:{id:'asc'}});
  const from=versions.find(row=>row.content===original),to=versions.find(row=>row.content===revised);assert(from&&to);
  const {RevisionAnalysisService}=require('../server/dist/src/writing/revision-analysis.service'),{RevisionAnalysisProvider}=require('../server/dist/src/writing/revision-analysis.provider'),{ConfigService}=require('../server/node_modules/@nestjs/config');
  const local='http://127.0.0.1:3165/v1',savedFetch=globalThis.fetch;let fail=true,requests=0;
  globalThis.fetch=async(url,init)=>{if(!String(url).startsWith(local))return savedFetch(url,init);requests++;if(fail)return new Response('{}',{status:503,headers:{'Content-Type':'application/json'}});const body=JSON.parse(init.body);
    if(String(url).endsWith('/embeddings'))return Response.json({data:body.input.map((_,index)=>({index,embedding:Array.from({length:768},(_,i)=>i===0?1:i===1?index+1:0)}))});
    const pairs=JSON.parse(body.messages[1].content);return Response.json({choices:[{message:{content:JSON.stringify({changes:pairs.map(pair=>({id:pair.id,category:'deep',confidence:0.6,evidenceBefore:pair.before,evidenceAfter:pair.after,explanation:'Explicit model contract fixture, not a validated classification.'}))})}}]});
  };
  try{
    const provider=new RevisionAnalysisProvider(new ConfigService({OPENAI_API_KEY:'explicit-contract-fixture',OPENAI_BASE_URL:local,OPENAI_EMBEDDING_BASE_URL:local,WRITING_ANALYSIS_MODEL:'fixture-classifier',WRITING_EMBEDDING_MODEL:'fixture-embedding'})),service=new RevisionAnalysisService(w,provider),actor={id:usersW[1].id,role:'teacher'},body={requestId:randomUUID(),fromKey:`snapshot:${from.id}`,toKey:`snapshot:${to.id}`,locale:'en'};
    await assert.rejects(service.analyze(actor,first.id,q.id,body),error=>error.status===503);fail=false;
    const result=await service.analyze(actor,first.id,q.id,body),before=requests,replay=await service.analyze(actor,first.id,q.id,body);assert.equal(result.id,replay.id);assert.equal(requests,before);assert.equal(result.model,'fixture-classifier');assert.equal(result.fromContent,original);assert.equal(result.result.changes[0].evidenceAfter,revised);assert(!('vectors'in result.result));
    await api('w',`/writing/sessions/${first.id}/questions/${q.id}/analysis`,wt[2],'GET',undefined,403);await api('w',`/writing/sessions/${first.id}/questions/${q.id}/analysis`,st,'POST',body,403);
    const rows=await api('w',`/writing/sessions/${first.id}/questions/${q.id}/analysis`,wt[1]);assert.equal(rows[0].id,result.id);assert(!JSON.stringify(rows).includes('"vectors"'));
  }finally{globalThis.fetch=savedFetch;}
 });
 const deleteWritingClass=()=>check('Writing class deletion stops only its unfinished sessions and preserves both identities and history',async()=>{
  await api('w',`/classes/${classesW[0].id}`,wt[1],'DELETE');
  assert.equal((await w.student.findUniqueOrThrow({where:{id:studentW.id}})).deletedAt,null);
  assert.equal(await w.studentClass.count({where:{studentId:studentW.id,classId:classesW[1].id,removedAt:null}}),1);
  assert.equal(await w.examSession.count({where:{examId:wx.id,status:'cancelled'}}),1);
  assert.equal(await w.examSession.count({where:{examId:wx.id}}),2);
 });
 for(const role of ['ADMIN','TEACHER','TEACHER','STUDENT'])usersS.push(await s.user.create({data:{email:`${tag}-s${usersS.length}@example.com`,name:`UI FIXTURE ${role}`,role,passwordHash:hash}}));
 for(let i=0;i<2;i++)classesS.push(await s.speakingClass.create({data:{name:`UI FIXTURE 口說班級 ${i}`,teacherId:usersS[i+1].id,members:{create:{userId:usersS[3].id}}}}));
 const tokens=[];for(const user of usersS)tokens.push((await api('s','/auth/login',null,'POST',{email:user.email,password},200)).accessToken);
 let sx,task,asset;
 await check('Speaking private banks, teacher scope and actual media verification',async()=>{
  sx=await api('s','/teaching/exams',tokens[1],'POST',{name:`UI FIXTURE ${tag}`,type:'IELTS',classId:classesS[0].id,schoolName:'Fixture school',folderName:'Discussion'},201);examsS.push(sx.id);
  const body=new FormData();body.append('file',new Blob([wave()],{type:'audio/wav'}),'opening.wav');asset=await api('s',`/task-assets/exam/${sx.id}`,tokens[1],'POST',body,201);
  await api('s',`/task-assets/exam/${sx.id}`,tokens[2],'GET',undefined,[403,404]);
  const bad=new FormData();bad.append('file',new Blob(['not audio'],{type:'audio/wav'}),'bad.wav');await api('s',`/task-assets/exam/${sx.id}`,tokens[1],'POST',bad,400);
  task=await api('s','/teaching/tasks',tokens[1],'POST',{examId:sx.id,title:'UI FIXTURE Dynamic discussion',taskType:'IELTS_PART_3',prompt:'Discuss libraries.',content:{question:'Why do people use libraries?',followUp:'How could libraries change?',audio:[{index:0,url:asset.url}],completeness:'complete'},timing:{answerSec:180,prepareSec:0},teacherReference:{discussionStrategy:'Ask for a reason based on the student answer.'},aiSettings:{adviceLimit:1,scoreLimit:2,advicePrompt:'Focus on clarity.',scorePrompt:'Use actual evidence.',advicePlan:['Explain one revision.']},hints:[]},201);
  await api('s',`/exams/tasks/${task.id}`,tokens[3],'GET',undefined,404);
  await api('s',`/learning-materials/${task.id}`,tokens[1],'PUT',{exampleZh:'圖書館提供安靜的空間。',explanations:[],version:0});
  await api('s',`/teaching/classes/${classesS[0].id}/publications`,tokens[1],'POST',{examId:sx.id,maxRuns:2,feedbackLocale:'EN',active:true},201);
  const visible=await api('s',`/exams/tasks/${task.id}`,tokens[3]);assert(!JSON.stringify(visible).includes('Ask for a reason'));assert(!JSON.stringify(visible).includes('How could libraries change?'));assert(!JSON.stringify(visible).includes('Focus on clarity.'));
 });
 await check('Speaking admin copy creates independent media, retains lineage and denies original teacher target access',async()=>{
  const body={name:'UI FIXTURE copied private bank',classId:classesS[1].id,schoolName:'Copy school',folderName:'Copy folder',requestId:randomUUID()};
  const copy=await api('s',`/teaching/exams/${sx.id}/copy`,tokens[0],'POST',body,201);examsS.push(copy.id);const replay=await api('s',`/teaching/exams/${sx.id}/copy`,tokens[0],'POST',body,201);assert.equal(copy.id,replay.id);assert.equal(copy.sourceExamId,sx.id);
  const copied=await s.task.findFirstOrThrow({where:{examId:copy.id}});assert.notEqual(copied.content.audio[0].url,task.content.audio[0].url);
  await api('s',`/teaching/exams/${copy.id}`,tokens[1],'PATCH',{name:'Unauthorized',schoolName:'',folderName:''},[403,404]);
 });
 const importApi=name=>import(pathToFileURL(path.join(root,'speaking/apps/api/dist',name)).href);
 const {RecordingRunsService}=await importApi('attempts/recording-runs.service.js'),{DiscussionsService}=await importApi('attempts/discussions.service.js'),{AttemptAiService}=await importApi('attempts/attempt-ai.module.js');
 const {ConfigService}=require('../speaking/apps/api/node_modules/@nestjs/config');const config=new ConfigService({FFPROBE_PATH:process.env.FFPROBE_PATH||'ffprobe'});
 const {StorageService}=await importApi('storage/storage.service.js');
 assert(['localhost','127.0.0.1'].includes(new URL(se.S3_ENDPOINT||'http://localhost:9000').hostname));
 const storage=new StorageService(new ConfigService({...se,S3_FORCE_PATH_STYLE:true}));mediaStorage=storage;
 const transcript='I enjoy the library because it is quiet.';
 const {parseCafp}=await import(pathToFileURL(path.join(root,'speaking/packages/ai/dist/cafp.js')).href);
 let failAi=false,calls=0;
 const ai={name:'explicit-contract-fixture',transcribe:async()=>({text:transcript,language:'en',segments:[],words:[],provider:'explicit-contract-fixture'}),score:async input=>{calls++;if(failAi)throw Error('fixture service failure');return parseCafp({overall_evaluation:'Contract fixture only.',dimension_scores:['complexity','accuracy','fluency','pragmaticsCohesion'].map(dimension=>({dimension,score:3,comment:'Fixture evidence.',evidence:transcript})),revision_feedback:[],revision_exception:'Fixture has no required revision.'},input,'explicit-contract-fixture','fixture-model','speaking-cafp-v3');}};
 const examiner={nextQuestion:async context=>({question:`Why is quiet study helpful?`,model:'fixture-examiner',promptVersion:'outwise-discussion-v1'}),speak:async()=>({bytes:wave(),mime:'audio/wav'})};
 const runs=new RecordingRunsService(s),discussion=new DiscussionsService(s,storage,examiner,config,ai),feedback=new AttemptAiService(s,ai);
 let run;
 await check('Dynamic discussion stores real audio segments, exact role history and idempotent retries',async()=>{
  run=await runs.reserve(usersS[3].id,{id:randomUUID(),taskId:task.id,questionIndex:0,mode:'PRACTICE'});
  run=await runs.event(usersS[3].id,run.id,{id:randomUUID(),kind:'START',role:'WAITING'});assert.equal(run.studentMs,0);
  const opening=await discussion.opening(usersS[3].id,run.id,randomUUID());assert.equal(opening.source,'teacher_opening');
  await s.recordingRun.update({where:{id:run.id},data:{studentMs:1500,role:'WAITING',roleStartedAt:new Date(),startedAt:new Date(Date.now()-5000)}});
  const body={requestId:randomUUID(),studentEndMs:1500,audioEndMs:1500},file={buffer:wave(),mimetype:'audio/wav'};
  const round=await discussion.next(usersS[3].id,run.id,body,file),again=await discussion.next(usersS[3].id,run.id,body,file);assert.equal(round.id,again.id);assert.equal(round.studentText,transcript);assert(round.examinerAudioUrl);
  await assert.rejects(discussion.next(usersS[3].id,run.id,{...body,audioEndMs:1600},file),error=>error.status===409);
  await assert.rejects(discussion.history({id:usersS[2].id,role:'TEACHER'},run.id),error=>error.status===404);
  assert.equal((await discussion.history({id:usersS[1].id,role:'TEACHER'},run.id)).rounds.length,2);
 });
 await check('Discussion clocks resume the same charged run and preserve frozen material/settings',async()=>{
  const before=await runs.get(usersS[3].id,run.id);const suspended=await runs.event(usersS[3].id,run.id,{id:randomUUID(),kind:'SUSPEND',durationMs:1500});assert.equal(suspended.status,'SUSPENDED');
  const resumed=await runs.event(usersS[3].id,run.id,{id:randomUUID(),kind:'RESUME'});assert.equal(resumed.studentMs,1500);assert.equal(resumed.quota.used,before.quota.used);
  const attempt=await s.attempt.findUniqueOrThrow({where:{id:run.attemptId}});assert.equal(attempt.assessmentSnapshot.aiSettings.adviceLimit,1);assert.equal(attempt.assessmentSnapshot.learningMaterial.exampleZh,'圖書館提供安靜的空間。');
  await runs.event(usersS[3].id,run.id,{id:randomUUID(),kind:'STOP',durationMs:1500,signalPeak:0.2});
  await storage.put(`contract-fixture/${tag}`,wave(),'audio/wav');
  await s.recording.create({data:{attemptId:run.attemptId,objectKey:`contract-fixture/${tag}`,mimeType:'audio/wav',durationMs:1500,sizeBytes:wave().length,status:'TRANSCRIBED',transcript:{create:{text:transcript,language:'en',segments:[],words:[],provider:'explicit-contract-fixture'}}}});
  await s.attempt.update({where:{id:run.attemptId},data:{status:'SUBMITTED',submittedAt:new Date()}});
 });
 await check('Independent AI quotas refund failure, replay one response and retain model metadata',async()=>{
  const actor={id:usersS[3].id,role:'STUDENT'},requestId=randomUUID();failAi=true;await assert.rejects(feedback.generate(actor,run.attemptId,{requestId,kind:'advice'}),error=>error.status===503);assert.equal((await feedback.history(actor,run.attemptId)).used.advice,0);
  failAi=false;const first=await feedback.generate(actor,run.attemptId,{requestId,kind:'advice'}),before=calls,retry=await feedback.generate(actor,run.attemptId,{requestId,kind:'advice'});assert.equal(first.id,retry.id);assert.equal(calls,before);assert.equal(first.resultJson.model,'fixture-model');assert(!('overall' in first.resultJson.assessment));
  await assert.rejects(feedback.generate(actor,run.attemptId,{requestId:randomUUID(),kind:'advice'}),error=>error.status===403);
  await assert.rejects(feedback.generate({id:usersS[2].id,role:'TEACHER'},run.attemptId,{requestId:randomUUID(),kind:'score'}),error=>error.status===404);
 });
 await check('Teacher review is append-only and cannot replace the AI score',async()=>{
  const score=await s.score.create({data:{attemptId:run.attemptId,overall:60,dimensions:{complexity:3,accuracy:3,fluency:3,pragmaticsCohesion:3},details:{provider:'explicit-contract-fixture'},model:'fixture-model',promptVersion:'speaking-cafp-v3'}});
  const body={requestId:randomUUID(),reason:'Explicit contract fixture review.',dimensions:{complexity:3,accuracy:3.5,fluency:4,pragmaticsCohesion:4.5}},actor={id:usersS[1].id,role:'TEACHER'};
  const review=await feedback.review(actor,run.attemptId,body);assert.equal(review.overall,4);assert.equal((await feedback.review(actor,run.attemptId,body)).id,review.id);assert.equal((await s.score.findUniqueOrThrow({where:{id:score.id}})).overall,60);
  await assert.rejects(feedback.review({id:usersS[3].id,role:'STUDENT'},run.attemptId,body),error=>error.status===403);
 });
 if(process.argv.includes('--ui')){
  const fixture={tag,password,writing:{admin:usersW[0],teacher:usersW[1],student:{id:studentW.id,studentId:studentW.studentId},classId:classesW[0].id,examId:wx.id,questionId:q.id,sessionId:first.id},speaking:{admin:usersS[0],teacher:usersS[1],student:usersS[3],classId:classesS[0].id,examId:sx.id,taskId:task.id,attemptId:run.attemptId}};
  const target=path.join(root,'.secrets/outwise-final-review-fixture.json');fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,JSON.stringify(fixture,null,2));console.log('UI_READY: local disposable review fixtures are retained until stdin receives continue.');
  await new Promise(resolve=>process.stdin.once('data',resolve));
  process.stdin.pause();
  for(let index=0;index<usersS.length;index++)tokens[index]=(await api('s','/auth/login',null,'POST',{email:usersS[index].email,password},200)).accessToken;
 }
 await deleteWritingClass();
 await check('Speaking examples stay frozen after submission; class deletion preserves accounts and history',async()=>{
  await api('s',`/learning-materials/${task.id}`,tokens[1],'PUT',{exampleZh:'已修改的教材。',explanations:[],version:1});
  assert.equal((await api('s',`/learning-materials/${task.id}?attemptId=${run.attemptId}`,tokens[3])).exampleZh,'圖書館提供安靜的空間。');
  await api('s',`/teaching/classes/${classesS[0].id}`,tokens[1],'DELETE');assert.equal((await s.user.findUniqueOrThrow({where:{id:usersS[3].id}})).deletedAt,null);assert.equal(await s.classMember.count({where:{classId:classesS[1].id,userId:usersS[3].id,removedAt:null}}),1);assert.equal(await s.attempt.count({where:{id:run.attemptId}}),1);
  await assert.rejects(s.task.delete({where:{id:task.id}}),error=>error.code==='P2003');
 });
 await w.student.delete({where:{id:studentW.id}}).catch(()=>undefined);
 fs.writeFileSync(path.join(output,'backend.json'),JSON.stringify({generatedAt:new Date().toISOString(),passed:true,checks,providerEvidence:'AI/STT/TTS contract uses an explicitly named local fixture; not a real-provider quality pass.',smtp:'not configured',physicalMicrophone:'not verified'},null,2));
}
main().catch(error=>{console.error(error);fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({passed:false,checks,error:String(error)},null,2));process.exitCode=1;}).finally(async()=>{
 const recordings=await s.recording.findMany({where:{attempt:{task:{examId:{in:examsS}}}},select:{objectKey:true}}),rounds=await s.discussionRound.findMany({where:{run:{task:{examId:{in:examsS}}}},select:{studentAudioKey:true,examinerAudioKey:true}});
 const assets=await s.taskAsset.findMany({where:{examId:{in:examsS}},select:{objectKey:true}});const keys=new Set([...assets.map(row=>row.objectKey),...recordings.map(row=>row.objectKey),...rounds.flatMap(row=>[row.studentAudioKey,row.examinerAudioKey])].filter(Boolean));const {S3Client,DeleteObjectCommand}=require('../speaking/apps/api/node_modules/@aws-sdk/client-s3');const storage=new S3Client({region:se.S3_REGION||'us-east-1',endpoint:se.S3_ENDPOINT||'http://localhost:9000',forcePathStyle:true,credentials:{accessKeyId:se.S3_ACCESS_KEY||'minioadmin',secretAccessKey:se.S3_SECRET_KEY||'minioadmin'}});
 await deleteSpeakingFixtures(s,examsS);for(const key of keys)await storage.send(new DeleteObjectCommand({Bucket:se.S3_BUCKET||'speakingwise-audio',Key:key}));storage.destroy();mediaStorage?.client?.destroy();
 await s.speakingClass.deleteMany({where:{id:{in:classesS.map(row=>row.id)}}});await s.user.deleteMany({where:{id:{in:usersS.map(row=>row.id)}}});
 await deleteWritingFixtures(w,examsW);await w.studentPasswordResetRequest.deleteMany({where:{student:{studentId:tag}}});await w.student.deleteMany({where:{studentId:tag}});await w.class.deleteMany({where:{id:{in:classesW.map(row=>row.id)}}});await w.teacher.deleteMany({where:{id:{in:usersW.map(row=>row.id)}}});await w.questionImageAsset.deleteMany({where:{uploadedBy:{in:usersW.map(row=>row.id)}}});if(imageFile&&fs.existsSync(imageFile))fs.unlinkSync(imageFile);await s.$disconnect();await w.$disconnect();await pool.end();
});
