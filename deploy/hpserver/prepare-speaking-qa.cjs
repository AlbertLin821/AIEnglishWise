const fs=require('node:fs'),assert=require('node:assert/strict');
const f=JSON.parse(fs.readFileSync('/tmp/outwise-qa-speaking.json','utf8'));
const {PrismaClient}=require('/app/speaking/apps/api/node_modules/@prisma/client');const db=new PrismaClient();
(async()=>{try{
 const classroom=await db.speakingClass.findUniqueOrThrow({where:{id:f.classId}});assert.equal(classroom.teacherId,f.teacher.id);assert.equal(classroom.name,f.tag);
 const exam=await db.exam.create({data:{name:f.tag+'-recording',type:'TOEIC',classId:f.classId,createdBy:f.teacher.id}});
 const source=await db.task.findFirstOrThrow({where:{taskType:'READ_ALOUD',exam:{classId:null}},include:{hints:true}});
 const task=await db.task.create({data:{examId:exam.id,taskType:'READ_ALOUD',order:0,title:'QA reading response',prompt:'Read the text aloud.',content:{text:source.content.text ?? source.prompt},timing:{prepareSec:0,answerSec:45,recordingLimit:3},hints:{create:source.hints.map(h=>({level:h.level,locale:h.locale,text:h.text}))}}});
 f.practiceTaskId=task.id;f.privateExamId=exam.id;
 const response=await fetch('http://localhost:3002/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:f.teacher.email,password:f.password})});const login=await response.json();
 const r=await fetch(`http://localhost:3002/api/teaching/classes/${f.classId}/publications`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+login.accessToken},body:JSON.stringify({examId:exam.id,maxRuns:3,active:true,feedbackLocale:'EN'})});assert(r.ok);
 fs.writeFileSync('/tmp/outwise-qa-speaking.json',JSON.stringify(f),{mode:0o600});console.log('Private one-question QA assessment and practice created.');
}finally{await db.$disconnect();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
