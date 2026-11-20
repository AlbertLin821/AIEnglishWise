process.env.UI_REVIEW_RESUME='1';process.env.UI_REVIEW_URL='http://127.0.0.1:5196';
const {chromium}=require('../client/node_modules/playwright'),fs=require('node:fs'),r=require('./capture-ui-review.cjs');
const f=JSON.parse(fs.readFileSync('.secrets/outwise-final-review-fixture.json'));
async function main(){const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();try{
 await page.goto(r.base+'/student/login');await page.locator('input').first().fill(f.writing.student.studentId);await page.locator('input[type=password]').fill(f.password);await page.locator('button[type=submit]').click();await page.getByRole('button',{name:'確認進入考試',exact:true}).click();await page.waitForURL('**/student/exams');
 await page.goto(r.base+`/student/result/${f.writing.examId}?sessionId=${f.writing.sessionId}`);await page.getByText('I enjoy the quiet library.',{exact:true}).waitFor();await r.snap(page,'147-writing-student-result','Writing 交卷後結果與教材','本輪新增與更新','2026-11-20 重新擷取；保留當時發布的中文範例。明示合約測試資料。');r.screens.at(-1).brandVersion='outwise-sections-v1';r.screens.at(-1).capturedAt=new Date().toISOString();r.persist();
}finally{await browser.close();}}main().catch(e=>{console.error(e);process.exitCode=1;});
