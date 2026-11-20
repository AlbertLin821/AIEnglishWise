const {chromium}=require('../client/node_modules/playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const f=JSON.parse(fs.readFileSync('.secrets/outwise-final-review-fixture.json'));
process.env.UI_REVIEW_RESUME='1';process.env.UI_REVIEW_URL='http://127.0.0.1:5196';
const review=process.env.OUTWISE_CAPTURE_RUN ? require('./capture-ui-review.cjs') : null;
async function capture(page,id,title){if(review)await review.snap(page,id,title,'口說錄音與討論計時','本輪實際瀏覽器擷取。Chrome 合成麥克風與 10 秒考官音訊測試素材；正式 AI 服務未設定。');}
const report={checks:[],events:[],device:'Chrome fake microphone',provider:'Real providers are unconfigured; automatic failed follow-ups use explicitly labeled backup questions.'};
async function main(){const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});const context=await browser.newContext({permissions:['microphone'],viewport:{width:1440,height:1000}}),page=await context.newPage();page.setDefaultTimeout(15000);
 page.on('response',async r=>{if(r.url().includes('/recording-runs/')){const d=await r.json().catch(()=>({}));if(d.id)report.events.push({id:d.id,status:d.status,studentMs:d.studentMs,waitingMs:d.waitingMs,examinerMs:d.examinerMs,quota:d.quota});}});
 try{
  await page.goto('http://127.0.0.1:5196/speaking/login');await page.locator('input[type=email]').fill(f.speaking.student.email);await page.locator('input[type=password]').fill(f.password);await page.locator('button[type=submit]').click();await page.waitForURL('**/speaking/');
  if(review)await page.route('**/discussions/rounds/*/audio/examiner',route=>{const samples=16000*10,body=Buffer.alloc(44+samples*2);body.write('RIFF');body.writeUInt32LE(body.length-8,4);body.write('WAVEfmt ',8);body.writeUInt32LE(16,16);body.writeUInt16LE(1,20);body.writeUInt16LE(1,22);body.writeUInt32LE(16000,24);body.writeUInt32LE(32000,28);body.writeUInt16LE(2,32);body.writeUInt16LE(16,34);body.write('data',36);body.writeUInt32LE(samples*2,40);return route.fulfill({status:200,contentType:'audio/wav',body});});
  await page.goto('http://127.0.0.1:5196/speaking/practice/'+f.speaking.taskId);await page.getByRole('button',{name:'錄音',exact:true}).filter({visible:true}).first().click();await page.getByRole('button',{name:'取得開場題',exact:true}).click();await page.getByRole('button',{name:'播放考官',exact:true}).click();
  await capture(page,'138-speaking-discussion-examiner','討論：考官發言不扣學生時間');
  await page.getByRole('button',{name:'開始這回合作答',exact:true}).waitFor({state:'visible'});await page.waitForTimeout(review?10500:2200);
  await capture(page,'139-speaking-discussion-waiting','討論：考官結束、等待學生接續');
  for(let round=0;round<3;round++){
   console.log('START STUDENT TURN '+(round+1));await page.getByRole('button',{name:'開始這回合作答',exact:true}).click();
   if(round===0){await capture(page,'137-speaking-discussion-student','討論：學生回合計時');await capture(page,'211-discussion-live-20261120','動態討論：學生回合作答中');}
   if(round<2){await page.getByRole('button',{name:'使用備用追問',exact:true}).waitFor({timeout:70000});await page.getByRole('button',{name:'使用備用追問',exact:true}).click();await page.getByRole('button',{name:'開始這回合作答',exact:true}).waitFor();report.checks.push('Automatic 60-second turn '+(round+1)+' pauses for failed STT and uses a labeled backup');console.log('END STUDENT TURN '+(round+1));}
   else await page.getByText('伺服器已收件，重送會沿用同一筆錄音。',{exact:true}).waitFor({timeout:70000});
  }
  await page.waitForTimeout(500);const end=report.events.filter(x=>x.status==='RECEIVED').at(-1);assert(end);assert.equal(end.studentMs,180000);assert(end.examinerMs>=1000);assert(end.waitingMs>=1000);const started=report.events.find(x=>x.status==='RECORDING');assert.equal(end.id,started.id);assert.equal(end.quota.used,started.quota.used);report.checks.push('Exactly 180000 student milliseconds automatically stops and receives one charged run; examiner and waiting are separate');
  await capture(page,'140-speaking-discussion-180-complete','討論：學生滿 180 秒自動停止與保存');await capture(page,'213-discussion-180-20261120','動態討論：180 秒完成並收件');
  await page.screenshot({path:'_codex_artifacts/remaining-20261120/discussion-full-180.png',fullPage:true});report.passed=true;console.log('PASS full 180-second student budget');
 }finally{report.finalText=(await page.locator('body').innerText()).slice(-4000);fs.writeFileSync('_codex_artifacts/remaining-20261120/discussion-full-budget.json',JSON.stringify(report,null,2));await browser.close();}
}main().catch(e=>{console.error(e);process.exitCode=1;});
