const {chromium}=require('../client/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const f=JSON.parse(fs.readFileSync('.secrets/outwise-final-review-fixture.json'));
process.env.UI_REVIEW_RESUME='1';process.env.UI_REVIEW_URL='http://127.0.0.1:5196';
const review=process.env.OUTWISE_CAPTURE_RUN?require('./capture-ui-review.cjs'):null;
async function capture(page,id,title){if(review)await review.snap(page,id,title,'口說錄音與討論計時','本輪瀏覽器重新擷取；Chrome 合成麥克風，正式 AI 服務尚未設定。');}
const report={checks:[],events:[],device:'Chrome fake media device, not physical microphone',externalProviders:'Not configured. Teacher opening audio and explicit unavailable/backup states are tested.'};
async function main(){
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 const context=await browser.newContext({permissions:['microphone'],viewport:{width:1440,height:1000}}),page=await context.newPage();page.setDefaultTimeout(12000);
 page.on('response',async r=>{if(r.url().includes('/recording-runs/')){const data=await r.json().catch(()=>({}));report.events.push({status:r.status(),path:new URL(r.url()).pathname,runId:data.id,runStatus:data.status,studentMs:data.studentMs,quota:data.quota});}});
 try{
  const route='http://127.0.0.1:5196/speaking/practice/'+f.speaking.taskId;
  await page.goto('http://127.0.0.1:5196/speaking/login');await page.locator('input[type=email]').fill(f.speaking.student.email);await page.locator('input[type=password]').fill(f.password);await page.locator('button[type=submit]').click();await page.waitForURL('**/speaking/');
  await page.goto(route);await page.getByRole('button',{name:'錄音',exact:true}).filter({visible:true}).first().waitFor();
  await page.getByRole('button',{name:'錄音',exact:true}).filter({visible:true}).first().click();await page.getByRole('button',{name:'取得開場題',exact:true}).waitFor();
  await page.waitForTimeout(3500);assert.match(await page.locator('body').innerText(),/學生.*0.*180/);report.checks.push('Waiting after START consumes no student seconds');
  await page.getByRole('button',{name:'取得開場題',exact:true}).click();await page.getByRole('button',{name:'播放考官',exact:true}).waitFor();await page.getByRole('button',{name:'播放考官',exact:true}).click();
  await page.getByRole('button',{name:'開始這回合作答',exact:true}).waitFor({state:'visible'});await page.waitForTimeout(2200);await page.getByRole('button',{name:'開始這回合作答',exact:true}).click();await page.waitForTimeout(5500);
  await page.screenshot({path:'_codex_artifacts/remaining-20261120/discussion-recording.png',fullPage:true});
  await capture(page,'70-recording','錄音進行中：學生回合');
  await page.getByRole('link',{name:'返回',exact:true}).click();await page.getByRole('heading',{name:'口說練習',exact:true}).waitFor();await page.goto(route);await page.getByText(/已恢復本機保存的錄音片段/).waitFor();
  await capture(page,'72-draft-restored','本機錄音草稿已還原');
  await page.waitForTimeout(500);
  const before=report.events.filter(x=>x.runStatus==='SUSPENDED').at(-1);assert(before&&before.studentMs>=3000);report.checks.push('Navigation saves audio and suspends a nonzero student clock');
  await page.getByRole('button',{name:'錄音',exact:true}).filter({visible:true}).first().click();await page.waitForTimeout(1000);const resumed=report.events.filter(x=>x.runStatus==='RECORDING').at(-1);assert.equal(resumed.runId,before.runId);assert.equal(resumed.quota.used,before.quota.used);assert(resumed.studentMs>=before.studentMs);report.checks.push('Resume preserves run id, elapsed time and charged quota');
  await page.getByRole('button',{name:'開始這回合作答',exact:true}).click();await page.waitForTimeout(3500);
  await page.reload();await page.getByText(/已恢復本機保存的錄音片段/).waitFor();await page.waitForTimeout(500);
  const afterReload=report.events.filter(x=>x.runStatus==='SUSPENDED').at(-1);assert.equal(afterReload.runId,before.runId);assert.equal(afterReload.quota.used,before.quota.used);assert(afterReload.studentMs>=before.studentMs);report.checks.push('A real reload restores the periodic audio checkpoint without resetting the clock or quota');
  await page.getByRole('button',{name:'錄音',exact:true}).filter({visible:true}).first().click();await page.getByRole('button',{name:'開始這回合作答',exact:true}).click();await page.waitForTimeout(2000);
  await context.setOffline(true);await page.getByRole('button',{name:'停止錄音',exact:true}).filter({visible:true}).first().click();await page.getByRole('button',{name:'同步並補傳原錄音',exact:true}).waitFor();
  await context.setOffline(false);await page.getByRole('button',{name:'同步並補傳原錄音',exact:true}).click();await page.waitForTimeout(1000);
  await page.getByText('AI 服務尚未可用。錄音已保存，管理員完成設定後可重試，不重扣錄音次數。',{exact:true}).waitFor();
  assert(!(await page.locator('body').innerText()).includes('AI_UNAVAILABLE'));assert(!(await page.locator('body').innerText()).includes('錄音已保存，正在轉寫。'));
  const received=report.events.filter(x=>x.runStatus==='RECEIVED').at(-1);assert.equal(received.runId,before.runId);assert.equal(received.quota.used,before.quota.used);report.checks.push('Offline STOP and online upload replay receive the same run without another recording charge');
  await page.screenshot({path:'_codex_artifacts/remaining-20261120/discussion-resumed-stopped.png',fullPage:true});report.checks.push('Resumed recording stops and is received; unavailable AI shows a localized saved-recording message, not a raw code or endless processing');
  await capture(page,'71-recorded','錄音收件：AI 未設定時保留錄音');await capture(page,'212-discussion-resume-20261120','討論續錄與離線補傳完成');
 }finally{report.finalText=(await page.locator('body').innerText()).slice(-7000);await page.screenshot({path:'_codex_artifacts/remaining-20261120/discussion-final.png',fullPage:true});fs.writeFileSync('_codex_artifacts/remaining-20261120/discussion-browser.json',JSON.stringify(report,null,2));await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
