process.env.UI_REVIEW_RESUME = '1';
process.env.UI_REVIEW_URL = 'http://127.0.0.1:5196';
const fs = require('node:fs'), assert = require('node:assert/strict');
const { chromium } = require('../client/node_modules/playwright');
const { PrismaClient } = require('../speaking/apps/api/node_modules/@prisma/client');
const bcrypt = require('../speaking/apps/api/node_modules/bcryptjs');
const env = require('../server/node_modules/dotenv').parse(fs.readFileSync('speaking/.env'));
if (!/^postgresql:\/\/[^/]+@(localhost|127\.0\.0\.1):\d+\/speakingwise(?:\?.*)?$/.test(env.DATABASE_URL)) throw Error('Local fixture database required');
const db = new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
const f = JSON.parse(fs.readFileSync('.secrets/outwise-final-review-fixture.json'));
const r = require('./capture-ui-review.cjs');
const note = '本輪實際網站重新擷取。UI FIXTURE 是暫時介面測試資料，分數不代表正式 AI 品質。';
let empty;
async function main() {
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 async function login(actor){const page=await browser.newPage({viewport:{width:1440,height:1000},permissions:['microphone']});page.setDefaultTimeout(15000);await page.goto(r.base+'/speaking/login');await page.locator('input[type=email]').fill(actor.email);await page.locator('input[type=password]').fill(f.password);await page.locator('button[type=submit]').click();await page.waitForURL('**/speaking/');return page;}
 async function snap(p,id,title){await r.snap(p,id,title,'口說完整介面更新',note);}
 async function route(p,url,id,title){await p.goto(r.base+url);await snap(p,id,title);}
 try {
  const p=await login(f.speaking.student);
  for(const [url,id,title] of [['practice','51-speaking-practice','口說練習題庫'],['mock','52-speaking-mock','口說測驗選卷與歷史'],['progress','53-speaking-progress','口說學習記錄'],['materials','54-speaking-materials','口說教材資源']])await route(p,'/speaking/'+url,id,title);
  await route(p,'/speaking/progress','86-learning-statistics','學習統計：目前資料與量尺');
  await route(p,'/speaking/progress/'+f.speaking.attemptId,'75-attempt-detail','交卷後作答詳情與分數');
  await snap(p,'73-speaking-score','口說評分摘要與教師覆核');
  await p.getByRole('button',{name:/錄音回放|播放錄音|回放|重聽/}).first().click();await p.locator('audio').first().waitFor();await snap(p,'76-playback','歷史錄音回放');
  await p.goto(r.base+'/speaking/materials');await r.settle(p);await p.locator('input[type=search]').fill('outwise-no-matching-material-20261120');await snap(p,'77-material-empty','教材搜尋無結果');
  await p.locator('input[type=search]').fill('');await p.locator('summary').first().click();await snap(p,'78-material-hint','教材提示展開');
  await p.goto(r.base+'/speaking/settings');await r.settle(p);await p.getByRole('button',{name:'儲存',exact:true}).click();await p.getByText('已儲存',{exact:true}).waitFor();await snap(p,'79-settings-saved','個人設定儲存成功');
  await p.goto(r.base+'/speaking/');await r.settle(p);await p.getByRole('button',{name:f.speaking.student.name,exact:true}).click();await snap(p,'82-account-menu','口說帳號選單');
  await p.goto(r.base+'/speaking/');await p.setViewportSize({width:390,height:844});await p.getByRole('button',{name:'Open menu',exact:true}).click();
  const file='screens/81-speaking-mobile-menu-mobile.png';await p.screenshot({path:require('node:path').join(r.output,file),fullPage:true});r.screens.push({...require('./fresh-review-paths.cjs').metadata(),id:'81-speaking-mobile-menu',title:'口說手機導覽展開',group:'語言與導覽',note,url:p.url(),images:{mobile:file}});r.persist();await p.setViewportSize({width:1440,height:1000});
  empty=await db.user.create({data:{email:`fresh-empty-${Date.now()}@example.test`,name:'UI FIXTURE 空白帳號',passwordHash:await bcrypt.hash(f.password,4)}});const ep=await login(empty);await route(ep,'/speaking/progress','53-speaking-progress-empty','新帳號：學習記錄空資料');
  const token=await fetch('http://127.0.0.1:3002/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:f.speaking.student.email,password:f.password})}).then(x=>x.json());
  const exams=await fetch('http://127.0.0.1:3002/api/exams',{headers:{Authorization:'Bearer '+token.accessToken}}).then(x=>x.json());
  const tasks=exams.flatMap(e=>e.sections.flatMap(s=>s.tasks));const reading=tasks.find(t=>t.taskType==='READ_ALOUD');
  assert(reading,'A seeded reading task with segmented audio is required');await p.goto(r.base+'/speaking/practice/'+reading.id);await p.getByText('分段重聽',{exact:true}).click();await snap(p,'87-question-audio-segments','題目音檔與分段重聽');
  await p.goto(r.base+'/speaking/mock');await p.getByRole('button',{name:'開始測驗',exact:true}).filter({visible:true}).first().click();await p.locator('progress').waitFor();const sessionUrl=p.url();await snap(p,'84-mock-active','口說測驗：計時與鎖題');await p.reload();await p.locator('progress').waitFor();assert.equal(p.url(),sessionUrl);await snap(p,'85-mock-resumed','重新整理後續考');
  const sessionId=new URL(sessionUrl).searchParams.get('session');const owned=await db.examSession.findUniqueOrThrow({where:{id:sessionId}});assert.equal(owned.userId,f.speaking.student.id);assert.equal(owned.examId,f.speaking.examId);await db.examSession.update({where:{id:sessionId},data:{status:'SUBMITTED',submittedAt:new Date()}});await p.reload();await p.getByText('已交卷',{exact:true}).first().waitFor();await snap(p,'83-mock-submitted','已交卷：結果與教材（測試場次）');
  const source=await db.score.findUniqueOrThrow({where:{attemptId:f.speaking.attemptId}});const audio=await db.recording.findFirstOrThrow({where:{attemptId:f.speaking.attemptId}});
  for(let i=0;i<52;i++)await db.attempt.create({data:{userId:f.speaking.student.id,taskId:f.speaking.taskId,classId:f.speaking.classId,mode:'PRACTICE',status:'SCORED',startedAt:new Date(Date.now()-(52-i)*86400000),submittedAt:new Date(Date.now()-(52-i)*86400000+30000),assessmentSnapshot:{questionVersion:'fresh-ui-fixture'},recordings:{create:{objectKey:audio.objectKey,mimeType:audio.mimeType,durationMs:audio.durationMs,sizeBytes:audio.sizeBytes,status:audio.status}},score:{create:{overall:60+i%21,dimensions:source.dimensions,details:{...source.details,provider:'ui-fixture'},model:'ui-fixture',promptVersion:'ui-fixture-20261120'}}}});
  await p.goto(r.base+'/speaking/progress');await p.getByText('這是介面驗證用資料，並非實際學生表現。',{exact:true}).waitFor();await snap(p,'92-learning-trends','學習趨勢與重做比較（明示測試資料）');await snap(p,'74-progress-populated','學習記錄：有資料與分頁');
  const teacher=await login(f.speaking.teacher);await route(teacher,'/speaking/teaching','88-speaking-teacher','教師：所屬班級');await route(teacher,'/speaking/teaching?class='+f.speaking.classId+'&resultHistory=all','89-speaking-class-results','班級全部場次與 CSV');await teacher.getByRole('button',{name:'下一頁',exact:true}).last().click();await r.settle(teacher);await snap(teacher,'93-speaking-class-next-page','班級成績：下一頁');
  const admin=await login(f.speaking.admin);await route(admin,'/speaking/teaching?section=tasks','90-speaking-admin','管理員：題庫管理');await admin.getByRole('combobox',{name:'題庫編輯',exact:true}).selectOption(f.speaking.taskId);await admin.getByText('分層提示',{exact:true}).click();await snap(admin,'91-speaking-task-editor','題庫編輯：素材、時間與分層提示');await route(admin,'/speaking/teaching?section=roles','94-speaking-role-management','帳號角色：三種級別');
 }finally{r.persist();await browser.close();if(empty)await db.user.delete({where:{id:empty.id}});await db.$disconnect();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
