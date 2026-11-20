process.env.UI_REVIEW_RESUME='1';process.env.UI_REVIEW_URL='http://127.0.0.1:5196';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('../client/node_modules/playwright');
const {PrismaClient}=require('../speaking/apps/api/node_modules/@prisma/client');
const env=require('../server/node_modules/dotenv').parse(fs.readFileSync('speaking/.env'));
assert(['localhost','127.0.0.1'].includes(new URL(env.DATABASE_URL).hostname));
const db=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
const f=JSON.parse(fs.readFileSync('.secrets/outwise-final-review-fixture.json')),r=require('./capture-ui-review.cjs');
async function main(){const browser=await chromium.launch({channel:'chrome',headless:true});
async function login(actor){const p=await browser.newPage();await p.goto(r.base+'/speaking/login');await p.locator('input[type=email]').fill(actor.email);await p.locator('input[type=password]').fill(f.password);await p.locator('button[type=submit]').click();await p.waitForURL('**/speaking/');return p;}
async function capture(p,id,title){await r.snap(p,id,title,'口說管理','重新擷取目前介面；52 筆 UI FIXTURE 明示測試分數，非正式學生表現。');}
try{const rows=await db.attempt.findMany({where:{userId:f.speaking.student.id,taskId:f.speaking.taskId,classId:f.speaking.classId,score:{model:'ui-fixture'}}});assert.equal(rows.length,52);const audio=await db.recording.findFirstOrThrow({where:{attemptId:f.speaking.attemptId}});for(const row of rows)if(!await db.recording.count({where:{attemptId:row.id}}))await db.recording.create({data:{attemptId:row.id,objectKey:audio.objectKey,mimeType:audio.mimeType,durationMs:audio.durationMs,sizeBytes:audio.sizeBytes,status:audio.status}});
const teacher=await login(f.speaking.teacher);await teacher.goto(r.base+'/speaking/teaching?class='+f.speaking.classId+'&resultHistory=all');await teacher.getByRole('button',{name:'下一頁',exact:true}).last().waitFor();await capture(teacher,'89-speaking-class-results','班級全部場次與 CSV');await teacher.getByRole('button',{name:'下一頁',exact:true}).last().click();await r.settle(teacher);assert(new URL(teacher.url()).searchParams.get('classPage')==='1');await capture(teacher,'93-speaking-class-next-page','班級成績：下一頁');
const admin=await login(f.speaking.admin);await admin.goto(r.base+'/speaking/teaching?section=tasks');await capture(admin,'90-speaking-admin','管理員：題庫管理');await admin.getByRole('combobox',{name:'題庫編輯',exact:true}).selectOption(f.speaking.taskId);await admin.getByText('分層提示',{exact:true}).click();await capture(admin,'91-speaking-task-editor','題庫編輯：素材、時間與分層提示');await admin.goto(r.base+'/speaking/teaching?section=roles');await capture(admin,'94-speaking-role-management','帳號角色：三種級別');
}finally{r.persist();await browser.close();await db.$disconnect();}}
main().catch(e=>{console.error(e);process.exitCode=1;});
