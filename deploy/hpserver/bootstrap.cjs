const fs=require('node:fs'),assert=require('node:assert/strict');
const credentials=JSON.parse(fs.readFileSync('/run/outwise-bootstrap.json','utf8'));
const bcrypt=require('/app/server/node_modules/bcryptjs');
async function api(origin,route,token,body){const response=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});if(!response.ok)throw Error(`${route}: ${response.status} ${(await response.text()).slice(0,200)}`);return response.json();}
// Local Docker with the account center (credentials carry an "accounts" block): people and classes live there, so the
// platform modes stop and the first admin is created once in the account center with `node bootstrap.cjs accounts`.
const unified=()=>{if(!credentials.accounts)return false;console.log('Accounts are managed by the account center; run bootstrap.cjs accounts in accounts-api instead.');return true;};
async function accounts(){const {Pool}=require('/app/server/node_modules/pg');const url=new URL(process.env.DATABASE_URL);assert.equal(url.pathname,'/accounts');const admin=credentials.accounts?.admin;assert.ok(admin?.email&&admin.password,'Missing accounts.admin');const pool=new Pool({connectionString:process.env.DATABASE_URL});try{
 const account=admin.email.trim().toLowerCase();
 const {rows}=await pool.query('SELECT id FROM identities WHERE account=$1',[account]);
 if(rows.length){console.log('Account center already has the first admin.');return;}
 assert.equal(Number((await pool.query('SELECT count(*) n FROM identities')).rows[0].n),0,'Bootstrap only initializes an empty account center');
 const id=require('node:crypto').randomUUID();// bcrypt cost 12, same as speaking/apps/accounts/src/auth/auth.service.ts
 await pool.query('INSERT INTO identities (id, role, account, name, "passwordHash", "speakingEnabled", "writingEnabled") VALUES ($1, \'ADMIN\', $2, $3, $4, true, true)',[id,account,admin.name||'AIEnglishWise 管理員',await bcrypt.hash(admin.password,12)]);
 for(const platform of ['speaking','writing'])await pool.query('INSERT INTO sync_jobs (platform, kind, "refId", "nextAttemptAt") VALUES ($1, \'identity\', $2, now())',[platform,id]);
 console.log('Account center initialized: first admin created and queued for both platforms.');
 }finally{await pool.end();}}
async function writing(){if(unified())return;const {PrismaClient}=require('/app/server/node_modules/@prisma/client'),{PrismaPg}=require('/app/server/node_modules/@prisma/adapter-pg'),{Pool}=require('/app/server/node_modules/pg');const pool=new Pool({connectionString:process.env.DATABASE_URL}),db=new PrismaClient({adapter:new PrismaPg(pool)});try{
 assert.equal(new URL(process.env.DATABASE_URL).pathname,'/writing');
 const existingAdmin=await db.teacher.findUnique({where:{email:credentials.writing.admin.email}});
 if(!existingAdmin)assert.equal(await db.teacher.count(),0,'Bootstrap only initializes an empty deployment database');
 const admin=existingAdmin||await db.teacher.create({data:{email:credentials.writing.admin.email,passwordHash:await bcrypt.hash(credentials.writing.admin.password,12),role:'admin',name:'AIEnglishWise 管理員'}});
 const teacher=await db.teacher.findUnique({where:{email:credentials.writing.teacher.email}})||await db.teacher.create({data:{email:credentials.writing.teacher.email,passwordHash:await bcrypt.hash(credentials.writing.teacher.password,12),role:'teacher',name:'Writing 示範老師'}});
 const classroom=await db.class.findFirst({where:{name:'AIEnglishWise Writing 體驗班',createdBy:admin.id}})||await db.class.create({data:{name:'AIEnglishWise Writing 體驗班',description:'部署初始化的示範班級，非真實學生資料。',createdBy:admin.id,teachers:{create:{teacherId:teacher.id,role:'owner'}}}});
 if(credentials.writing.student) await db.student.upsert({where:{accountKey:credentials.writing.student.studentId},update:{},create:{studentId:credentials.writing.student.studentId,accountKey:credentials.writing.student.studentId,name:'Writing 體驗學生',schoolName:'AIEnglishWise 示範',passwordHash:await bcrypt.hash(credentials.writing.student.password,12),classes:{create:{classId:classroom.id}}}});
 const origin='http://writing-api:3000/api',login=await api(origin,'/auth/login',null,{email:teacher.email,password:credentials.writing.teacher.password});
 for(const kind of ['practice','assessment']){const title=kind==='practice'?'Writing 寫作練習（示範）':'Writing 寫作測驗（示範）';const exam=await db.exam.findFirst({where:{createdBy:teacher.id,title}})||await api(origin,'/exams',login.accessToken,{title,kind,classIds:[classroom.id],timeLimit:30,maxRuns:kind==='practice'?3:1,startTime:new Date(Date.now()-60000).toISOString(),endTime:new Date(Date.now()+365*86400000).toISOString()});if(exam.status==='published')continue;const question=await db.question.findFirst({where:{examId:exam.id}});if(question)await db.question.update({where:{id:question.id},data:{timeLimit:30}});else await api(origin,`/questions/exam/${exam.id}`,login.accessToken,{type:'email_writing',content:'Write an email to your teacher describing your English study plan. Explain your goal, your daily practice, and one question you would like to ask.',orderNum:1,maxPoints:100,timeLimit:30});await api(origin,`/exams/${exam.id}/publish`,login.accessToken,{});}
 console.log('Writing initialized: admin, teacher, student, assigned class and published sample assessments.');
 }finally{await db.$disconnect();await pool.end();}}
async function speaking(){if(unified())return;const {PrismaClient}=require('/app/speaking/apps/api/node_modules/@prisma/client');const db=new PrismaClient();try{
 assert.equal(new URL(process.env.DATABASE_URL).pathname,'/speaking');
 const existingAdmin=await db.user.findUnique({where:{email:credentials.speaking.admin.email}});
 if(!existingAdmin)assert.equal(await db.user.count(),credentials.speaking.student?1:0,'Only the bundled seed account may exist before initialization');
 if(!existingAdmin)await db.user.create({data:{email:credentials.speaking.admin.email,passwordHash:await bcrypt.hash(credentials.speaking.admin.password,12),role:'ADMIN',name:'AIEnglishWise 管理員'}});
 const teacher=await db.user.findUnique({where:{email:credentials.speaking.teacher.email}})||await db.user.create({data:{email:credentials.speaking.teacher.email,passwordHash:await bcrypt.hash(credentials.speaking.teacher.password,12),role:'TEACHER',name:'Speaking 示範老師'}});
 const student=credentials.speaking.student?(await db.user.findUnique({where:{email:credentials.speaking.student.email}})||await db.user.update({where:{email:'student@speakingwise.ai'},data:{email:credentials.speaking.student.email,passwordHash:await bcrypt.hash(credentials.speaking.student.password,12),name:'Speaking 體驗學生'}})):null;
 const classroom=await db.speakingClass.findFirst({where:{teacherId:teacher.id,name:'AIEnglishWise Speaking 體驗班'}})||await db.speakingClass.create({data:{name:'AIEnglishWise Speaking 體驗班',teacherId:teacher.id,...(student?{members:{create:{userId:student.id}}}:{})}});
 const {taskUnits}=await import('/app/speaking/packages/shared/dist/index.js');const manifest=JSON.parse(fs.readFileSync(fs.existsSync('/run/outwise-audio-manifest.json')?'/run/outwise-audio-manifest.json':'/app/audio-manifest.json','utf8'));for(const task of await db.task.findMany()){const audio=taskUnits(task).flatMap(unit=>manifest[unit.prompt]?[{...manifest[unit.prompt],index:unit.index}]:[]);if(task.taskType==='LISTEN_AND_REPEAT')assert.equal(audio.length,taskUnits(task).length,'Bundled repeat audio must be complete');await db.task.update({where:{id:task.id},data:{content:{...task.content,audio}}});}
 const origin='http://speaking-api:3002/api',login=await api(origin,'/auth/login',null,{email:teacher.email,password:credentials.speaking.teacher.password});
 for(const exam of await db.exam.findMany())await api(origin,`/teaching/classes/${classroom.id}/publications`,login.accessToken,{examId:exam.id,maxRuns:1,active:true,feedbackLocale:null});
 console.log('Speaking initialized: separate admin, teacher and student, assigned class, ten task types and published sample assessments.');
 }finally{await db.$disconnect();}}
({writing,speaking,accounts}[process.argv[2]]||speaking)().catch(error=>{console.error(error);process.exitCode=1;});
