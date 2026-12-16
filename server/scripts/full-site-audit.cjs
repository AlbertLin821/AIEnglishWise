const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '..');
process.chdir(root);
const database = process.env.AUDIT_DATABASE_URL || 'postgresql://postgres:local_audit_only@127.0.0.1:55437/writewise_audit_test';
const url = new URL(database);
assert(['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname === '/writewise_audit_test', 'Audit requires its dedicated local test database');
Object.assign(process.env, {DATABASE_URL:database,DIRECT_URL:database,DB_URL:database,JWT_SECRET:'writewise-isolated-audit-secret',OPENAI_API_KEY:'',GEMINI_API_KEY:'',NODE_ENV:'test',CORS_ORIGINS:'http://127.0.0.1:5192,http://localhost:5192',PORT:'3107'});
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/src/app.module');
const { configureApp } = require('../dist/src/configure-app');
const { PrismaService } = require('../dist/src/prisma/prisma.service');
const { ScoringService } = require('../dist/src/scoring/scoring.service');
const { AuthService } = require('../dist/src/auth/auth.service');
const { io } = require('../../client/node_modules/socket.io-client');
const output = path.resolve(root, '../_codex_artifacts/full-site-audit');fs.mkdirSync(output,{recursive:true});
const checks=[];
const rubric={taskCompletion:4,coherenceCohesion:3.5,lexicalResource:4,grammaticalRangeAccuracy:3};
async function main(){
 const app=await NestFactory.create(AppModule,{logger:['warn','error']});configureApp(app);
 const db=app.get(PrismaService),scoring=app.get(ScoringService);
 let capturedResetCode;
 app.get(AuthService).sendPasswordResetEmail=async(_email,_name,code)=>{capturedResetCode=code};
 scoring.scoreAI=async()=>({feedback:'EN:\nAdd one clear supporting detail.\nZH:\n請補充一個清楚的細節。',model:'synthetic-audit'});
 scoring.callBatchGradingModel=async prompt=>{
  const payload=JSON.parse(prompt.split('Submitted writing sessions:')[1].trim());
  const input=Array.isArray(payload)?payload:payload.sessions;
  return {modelUsed:'synthetic-audit',raw:JSON.stringify({sessions:input.map(s=>({sessionId:s.sessionId,overallFeedbackEn:'Clear writing with useful detail.',overallFeedbackZh:'內容清楚，可增加細節。',overallFeedbackVi:'',items:s.items.map(i=>({answerId:i.answerId,questionId:i.questionId,aiScore:80,aiFeedback:'EN:\nWriting Assessment\nOverall Writing Score: 4 / 5\nCEFR Level: B2\nTask Completion (TC)\nAdd detail.\nZH:\n寫作評量：請補充細節。',writingScore:i.questionType==='essay'?null:4,cefrLevel:i.questionType==='essay'?null:'B2',rubricSubscores:i.questionType==='essay'?null:rubric}))}))})};
 };
 await app.listen(3107,'127.0.0.1');
 const base='http://127.0.0.1:3107/api';
 async function api(method,route,token,body,status=200){
  const res=await fetch(base+route,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
  const text=await res.text();let data;try{data=JSON.parse(text)}catch{data=text}
  const allowed=Array.isArray(status)?status:[status];assert(allowed.includes(res.status),`${method} ${route}: expected ${allowed}, received ${res.status}: ${text.slice(0,400)}`);return {data,res};
 }
 const post=(route,token,body,status=[200,201])=>api('POST',route,token,body,status);
 const get=(route,token,status=200)=>api('GET',route,token,undefined,status);
 try {
  const home=await fetch('http://127.0.0.1:3107/');assert.equal(await home.text(),'OutWise AI API');assert.equal(home.headers.get('x-content-type-options'),'nosniff');
  await get('/exams',null,401);
  const admin=(await post('/auth/login',null,{email:'system@writewise.example',password:'SystemDemo123!'})).data;
  const teacher=(await post('/auth/login',null,{email:'teacher@writewise.example',password:'TeacherDemo123!'})).data;
  await post('/auth/login',null,{email:'viewer@writewise.example',password:'ViewerDemo123!'},401);
  const token=admin.accessToken;assert(token&&teacher.accessToken);
  await post('/auth/login',null,{email:'system@writewise.example',password:'incorrect'},401);
  await post('/classes',teacher.accessToken,{name:'Forbidden'},403);
  checks.push('teacher/admin login, inactive legacy role rejected, JWT and role protection, production middleware');
  const temporary=(await post('/teachers',token,{email:`audit-${randomUUID()}@example.invalid`,password:'AuditOriginal123!',name:'Audit reset account',role:'teacher'})).data;
  await post('/auth/request-reset',null,{email:temporary.email});assert(/^\d{6}$/.test(capturedResetCode));
  await post('/auth/reset-password',null,{email:temporary.email,code:capturedResetCode==='000000'?'111111':'000000',newPassword:'AuditReset123!'},400);
  await post('/auth/reset-password',null,{email:temporary.email,code:capturedResetCode,newPassword:'AuditReset123!'});
  await post('/auth/login',null,{email:temporary.email,password:'AuditReset123!'});
  await post('/auth/reset-password',null,{email:temporary.email,code:capturedResetCode,newPassword:'AuditReset123!'},400);
  await api('DELETE',`/teachers/${temporary.id}`,token);
  const announcement=(await post('/announcements',token,{title:'Audit announcement',content:'Synthetic announcement',isActive:true})).data;
  assert((await get('/announcements/active')).data.some(a=>a.id===announcement.id));
  await api('PUT',`/announcements/${announcement.id}`,token,{isActive:false});
  assert(!(await get('/announcements/active')).data.some(a=>a.id===announcement.id));
  await api('DELETE',`/announcements/${announcement.id}`,token);
  checks.push('teacher account create/delete, password-reset code lifecycle with email delivery intercepted, announcement create/edit/visibility/delete');
  const classA=(await post('/classes',token,{name:'Audit school '+Date.now()})).data;
  const classB=(await post('/classes',token,{name:'Audit graduate '+Date.now()})).data;
  await post(`/classes/${classA.id}/teachers`,token,{teacherId:teacher.teacher.id});
  const initialPassword = process.env.E2E_AUDIT_PASSWORD;
  if (!initialPassword) throw Error('Set E2E_AUDIT_PASSWORD to a unique test password');
  const student=(await post('/students',token,{initialPassword,studentId:'AUDIT'+Date.now(),name:'Audit Student',schoolName:'Synthetic school',classId:classA.id})).data;
  const login=(await post('/auth/student/verify',null,{studentId:student.studentId,password:initialPassword})).data;
  const st=login.accessToken;assert(st);
  await get('/exams',st,403);
  await get(`/students/${student.id+100000}/exams`,st,403);
  await post('/students',token,{studentId:'BAD',name:'Bad'},400);
  checks.push('class creation and teacher assignment, student creation/verification, DTO validation and student isolation');
  const createExam=async(title,kind,cid)=> (await post('/exams',token,{title,kind,classIds:[cid],timeLimit:30,startTime:new Date(Date.now()-60000).toISOString(),endTime:new Date(Date.now()+7200000).toISOString(),aiSettings:{revisionLimit:1,scoreLimit:1,revisionPrompts:[''],revisionTopics:['both'],scorePrompt:'',feedbackLanguage:'en-zh'}})).data;
  const exam=await createExam('Audit timed exam','assessment',classA.id);
  const other=await createExam('Audit graduate exam','assessment',classB.id);
  const practice=await createExam('Audit writing practice','practice',classA.id);
  const q1=(await post(`/questions/exam/${exam.id}`,token,{type:'multiple_choice',content:'Choose B',options:['A','B'],answer:'B',orderNum:1,maxPoints:100,timeLimit:10})).data;
  const q2=(await post(`/questions/exam/${exam.id}`,token,{type:'email_writing',content:'Write an email to your teacher.',orderNum:2,maxPoints:100,timeLimit:20})).data;
  const pq=(await post(`/questions/exam/${practice.id}`,token,{type:'email_writing',content:'Write an email about your studies.',orderNum:1,maxPoints:100})).data;
  await api('PUT',`/questions/${pq.id}`,token,{content:'Write an email about your studies and plans.'});
  await post(`/exams/${exam.id}/publish`,token,{});await post(`/exams/${practice.id}/publish`,token,{});
  await get(`/exams/${other.id}`,teacher.accessToken,403);
  const options=(await get(`/exams/options?classId=${classA.id}`,token)).data;assert(options.some(x=>x.id===exam.id));assert(!options.some(x=>x.id===other.id));
  const copy=(await post(`/exams/${exam.id}/copy`,token,{})).data;assert.notEqual(copy.id,exam.id);
  checks.push('exam/practice creation, question create/edit, publication, copying, class filters and cross-class access denial');
  const started=(await post(`/exams/${exam.id}/start`,st,{studentId:student.id})).data;const sid=started.session.id;
  assert.equal((await post(`/exams/${exam.id}/start`,st,{studentId:student.id})).data.session.id,sid);
  await post(`/exams/sessions/${sid}/answer`,st,{questionId:q1.id,content:'B'});
  await post(`/exams/sessions/${sid}/answer`,st,{questionId:q2.id,content:'Too early.'},400);
  for(let i=0;i<6;i++){const warning=(await post('/cheat/report',st,{sessionId:sid,eventType:'chinese_input',details:{eventId:randomUUID(),action:'repeat_attempt'}})).data;assert.equal(warning.action,'warn');assert(warning.observationOnly)}
  assert.equal((await db.examSession.findUnique({where:{id:sid}})).status,'in_progress');
  const socket=io('http://127.0.0.1:3107/cheat',{auth:{token},transports:['websocket'],reconnection:false});
  await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);setTimeout(()=>reject(Error('WebSocket connection timeout')),5000).unref()});socket.emit('teacher:join');
  await post('/cheat/report',st,{sessionId:sid,eventType:'grammar_extension',details:{eventId:randomUUID()}});
  await post('/cheat/report',st,{sessionId:sid,eventType:'grammar_extension',details:{eventId:randomUUID()}});
  const lock=(await post('/cheat/report',st,{sessionId:sid,eventType:'grammar_extension',details:{eventId:randomUUID()}})).data;assert.equal(lock.action,'paused');
  await post(`/cheat/${lock.log.id}/unlock`,token,{});socket.disconnect();
  assert.equal((await db.examSession.findUnique({where:{id:sid}})).status,'in_progress');
  checks.push('idempotent exam entry, per-question time gates, repeated IME non-locking, explicit violation lock/unlock and real WebSocket authentication');
  // Simulate passage of the first timed question in the dedicated database.
  await db.examSession.update({where:{id:sid},data:{startedAt:new Date(Date.now()-10*60000-1000)}});
  await post(`/exams/sessions/${sid}/answer`,st,{questionId:q2.id,content:'Dear teacher, I would like to discuss my study plan. Thank you.',wordCount:14,writingDurationSeconds:30});
  await post(`/exams/sessions/${sid}/telemetry`,st,{events:[{questionId:q2.id,eventType:'task_opened',createdAt:new Date().toISOString()}],snapshots:[{questionId:q2.id,content:'Dear teacher, this is a draft.',snapshotType:'manual',wordCount:6}]});
  await post(`/exams/sessions/${sid}/submit`,st,{});
  let final;for(let n=0;n<250;n++){final=await db.examSession.findUnique({where:{id:sid},include:{answers:true}});if(final.status==='graded')break;await new Promise(r=>setTimeout(r,100))}
  assert.equal(final.status,'graded');assert.equal(Number(final.answers.find(a=>a.questionId===q1.id).aiScore),100);const graded=final.answers.find(a=>a.questionId===q2.id);assert.equal(graded.cefrLevel,'B2');assert.equal(graded.rubricSubscores.taskCompletion,4);
  await post(`/exams/sessions/${sid}/answer`,st,{questionId:q2.id,content:'Late overwrite'},400);
  checks.push('answer persistence and telemetry, submission, objective scoring, real writing queue/parser/persistence with synthetic provider output, post-submit rejection');
  const ps=(await post(`/exams/${practice.id}/practice/start`,st,{})).data;const psid=ps.session.id;const content='Dear teacher, I am writing about my study plan. Thank you for your help.';
  const revision=(await post(`/writing/sessions/${psid}/questions/${pq.id}/ai-revision`,st,{content,requestId:randomUUID()})).data;assert(revision);
  await post(`/writing/sessions/${psid}/questions/${pq.id}/ai-revision`,st,{content,requestId:randomUUID()},400);
  const score=(await post(`/writing/sessions/${psid}/questions/${pq.id}/ai-score`,st,{content})).data;assert.equal(score.cefrLevel,'B2');
  await post(`/writing/sessions/${psid}/questions/${pq.id}/ai-score`,st,{content},400);
  checks.push('practice start, real revision reservation/usage logs, scoring persistence, per-question suggestion and scoring quotas');
  const date=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const results=(await get(`/exams/results?classId=${classA.id}&examId=${exam.id}&date=${date}`,token)).data;assert(results.some(r=>r.id===sid&&r.answers.some(a=>a.cefrLevel==='B2')));
  assert.equal((await get(`/exams/results?classId=${classA.id}&examId=${exam.id}&date=2000-01-01`,token)).data.length,0);
  await get(`/exams/results?classId=${classA.id}&date=2026-02-30`,token,400);
  for(const id of [exam.id,practice.id])for(const kind of ['metrics','raw-log']){const exportPath=kind==='metrics'?'metrics/export':'raw-log/export';const csv=(await get(`/writing/exams/${id}/${exportPath}?classId=${classA.id}&date=${date}`,token)).data;assert(typeof csv==='string'&&csv.length>100);if(kind==='metrics')assert(csv.includes('finalCefrLevel'));else assert(csv.includes('"answer"'))}
  checks.push('real date-filtered results, invalid date rejection, original scores/rubric/CEFR returned, practice and exam CSV exports');
  const fixture={api:'http://127.0.0.1:3107',classId:classA.id,otherClassId:classB.id,examId:exam.id,practiceId:practice.id,studentId:student.id,studentNumber:student.studentId,sessionId:sid,practiceSessionId:psid,date};
  fs.writeFileSync(path.join(output,'fixture.json'),JSON.stringify(fixture,null,2));
  fs.writeFileSync(path.join(output,'api-report.json'),JSON.stringify({passed:checks.length,checks,realPostgres:true,realHttp:true,realWebSocket:true,aiProvider:'synthetic output only; actual queue/parser/database',productionWrites:false},null,2));
  console.log(JSON.stringify({passed:checks.length,checks}));
  if(process.argv.includes('--serve')){console.log('AUDIT_SERVER_READY http://127.0.0.1:3107');return}
 }finally{if(!process.argv.includes('--serve'))await app.close()}
}
main().catch(e=>{console.error(e);process.exit(1)});
