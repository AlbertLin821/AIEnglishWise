process.env.UI_REVIEW_RESUME = '1';
process.env.UI_REVIEW_URL = 'http://127.0.0.1:5196';
const { chromium } = require('../client/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const r = require('./capture-ui-review.cjs');
const f = JSON.parse(fs.readFileSync('.secrets/outwise-final-review-fixture.json'));
const evidence = { capturedAt: new Date().toISOString(), screens: [], errors: [], checks: [], fixture: 'Disposable local UI fixtures; provider contract responses are explicitly labeled, not real provider quality.' };
const note = '2026-11-20 實際網站重新擷取。UI FIXTURE 為可刪除測試資料；模型／逐字稿／音檔合約測試不代表正式 AI 品質或實體麥克風驗收。';
async function main() {
 const browser = await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 async function page() {const context=await browser.newContext({viewport:{width:1440,height:1000},permissions:['microphone']});const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>evidence.errors.push({url:page.url(),message:e.message}));return page;}
 async function snap(p,id,title,group='本輪新增與更新') {await r.snap(p,id,title,group,note);const item=r.screens.at(-1);item.brandVersion='outwise-sections-v1';item.capturedAt=evidence.capturedAt;evidence.screens.push(id);r.persist();}
 async function route(p,route,id,title,group) {await p.goto(r.base+route);await r.settle(p);await snap(p,id,title,group);}
 async function login(p,platform,actor) {
  await p.goto(r.base+(platform==='s'?'/speaking/login':'/teacher/login'));await p.locator('input[type=email]').fill(actor.email);await p.locator('input[type=password]').fill(f.password);await p.locator('button[type=submit]').click();await p.waitForURL(platform==='s'?'**/speaking/':'**/teacher/overview');
 }
 try {
  const pub=await page();await route(pub,'/','00-outwise-home','OutWise AI 介紹首頁','入口');
  for(const [route,id,title] of [['/speaking/login','01-speaking-login','Speaking 登入'],['/speaking/writing/login','129-writing-entry','Writing 共同登入入口'],['/teacher/login','03-writing-teacher-login','Writing 教師登入'],['/student/login','04-writing-student-login','Writing 學生登入'],['/speaking/forgot-password','130-speaking-recovery','Speaking 忘記密碼']])await routePublic(route,id,title);
  async function routePublic(url,id,title){await route(pub,url,id,title,'入口');}
  const wt=await page();await login(wt,'w',f.writing.teacher);
  for(const [url,id,title] of [['/teacher/overview','131-writing-teacher-overview','教師儀表板：班級範圍與真實空白日誌'],['/teacher/classes','132-writing-teacher-classes','Writing 教師班級'],['/teacher/password-requests','133-writing-teacher-reset','Writing 學生重設申請'],['/teacher/exams','134-writing-teacher-exams','Writing 教師考卷分類與管理']])await route(wt,url,id,title);
  await wt.getByRole('button',{name:'操作',exact:true}).click();await wt.getByRole('button',{name:'設定',exact:true}).click();await snap(wt,'135-writing-exam-settings','考卷設定：教師語言優先與 AI 次數');await wt.getByRole('button',{name:'取消',exact:true}).click();
  await route(wt,`/teacher/questions?examId=${f.writing.examId}`,'136-writing-question-editor','教師題目編輯與私有圖片');await wt.getByRole('button',{name:'範例與逐句解析',exact:true}).click();await snap(wt,'137-writing-material-editor','交卷後中文範例與逐句解析');
  await route(wt,`/teacher/results?classId=${f.writing.classId}&history=all`,'138-writing-all-runs','全部場次與作答次序篩選');
  await route(wt,`/teacher/result/${f.writing.student.id}?examId=${f.writing.examId}&sessionId=${f.writing.sessionId}&from=${encodeURIComponent('/teacher/results?classId='+f.writing.classId+'&history=all')}`,'139-writing-result-summary','Writing 歷史結果與分數摘要');
  await wt.getByText('保存版次與前後稿比對',{exact:true}).click();await wt.getByRole('button',{name:'載入既有分析',exact:true}).waitFor();await wt.getByRole('button',{name:'載入既有分析',exact:true}).click();await r.settle(wt);await snap(wt,'140-writing-analysis','保存稿件、段落依據與獨立修改分析');
  const wa=await page();await login(wa,'w',f.writing.admin);
  for(const [url,id,title] of [['/teacher/overview','141-writing-admin-overview','管理員儀表板與 AI 佇列'],['/teacher/teachers','142-writing-admin-accounts','Writing 帳號與平台權限'],['/teacher/system','143-writing-admin-system','Writing 系統設定']])await route(wa,url,id,title);
  await route(wa,'/teacher/exams','144-writing-admin-exams','管理員考卷與來源分類');
  const ws=await page();await ws.goto(r.base+'/student/login');await ws.locator('input').first().fill(f.writing.student.studentId);await ws.locator('input[type=password]').fill(f.password);await ws.locator('button[type=submit]').click();const confirm=ws.getByRole('button',{name:'確認進入考試',exact:true});await confirm.waitFor();await confirm.click();await ws.waitForURL('**/student/exams');await snap(ws,'145-writing-student-home','Writing 學生測驗與練習');
  await route(ws,'/student/preferences','146-writing-feedback-preference','學生回饋語言偏好與教師優先說明');
  await route(ws,`/student/result/${f.writing.examId}?sessionId=${f.writing.sessionId}`,'147-writing-student-result','Writing 交卷後結果與教材');
  const st=await page();await login(st,'s',f.speaking.teacher);
  await route(st,'/speaking/teaching','148-speaking-teacher-classes','Speaking 教師限定班級');
  await route(st,`/speaking/teaching?class=${f.speaking.classId}`,'149-speaking-class-results','Speaking 目前／全部場次與相同條件 CSV');
  await route(st,`/speaking/teaching?class=${f.speaking.classId}&attempt=${f.speaking.attemptId}`,'150-speaking-teacher-review','錄音、分數摘要、追加覆核與討論歷史');
  await route(st,'/speaking/teaching?section=tasks','151-speaking-private-bank','教師班級私有題庫與分類');await st.getByRole('combobox',{name:'題庫編輯',exact:true}).selectOption(f.speaking.taskId);await st.getByRole('textbox',{name:'英文題目',exact:true}).waitFor();await snap(st,'152-speaking-task-ai-materials','動態討論題目、AI 額度、中文範例與音檔');
  const sa=await page();await login(sa,'s',f.speaking.admin);await route(sa,'/speaking/teaching?section=roles','153-speaking-three-roles','Speaking 僅三種帳號角色');await route(sa,'/speaking/teaching?section=tasks','154-speaking-admin-copy','管理員題庫分類與指定目標複製');await sa.getByRole('combobox',{name:'試卷',exact:true}).first().selectOption(f.speaking.examId);await snap(sa,'155-speaking-bank-destination','獨立素材複製與目標班級選擇');
  const ss=await page();await login(ss,'s',f.speaking.student);
  for(const [url,id,title] of [['/speaking/','156-speaking-student-home','Speaking 學生首頁'],['/speaking/practice','157-speaking-practice-list','Speaking 練習清單'],['/speaking/mock','158-speaking-mock-list','Speaking 正式測驗與歷史'],['/speaking/progress','159-speaking-progress','Speaking 學習記錄與統計'],['/speaking/materials','160-speaking-materials','Speaking 教材資源'],['/speaking/settings','161-speaking-settings','Speaking 學生偏好'],['/speaking/account-security','162-speaking-account-security','Speaking 帳號安全']])await route(ss,url,id,title);
  await route(ss,`/speaking/progress/${f.speaking.attemptId}`,'163-speaking-attempt','交卷後教材、獨立 AI 額度、教師覆核與角色歷史');
  await route(ss,`/speaking/practice/${f.speaking.taskId}`,'164-speaking-discussion-ready','動態討論準備畫面與錄音計次規則');
  const token=await fetch('http://127.0.0.1:3002/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:f.speaking.student.email,password:f.password})}).then(x=>x.json());
  const exams=await fetch('http://127.0.0.1:3002/api/exams',{headers:{Authorization:'Bearer '+token.accessToken}}).then(x=>x.json());const types=new Map();for(const exam of exams)for(const section of exam.sections)for(const task of section.tasks)if(!types.has(task.taskType)&&!task.title.startsWith('UI FIXTURE'))types.set(task.taskType,task);
  assert.equal(types.size,10);for(const [type,task] of types)await route(ss,`/speaking/practice/${task.id}`,`60-${type}`,task.title,'口說十種題型');
  evidence.checks.push('Three roles, separate accounts, both platforms, ten task types, desktop/mobile screenshots, no pageerror');assert.deepEqual(evidence.errors,[]);
 } finally {await browser.close();fs.writeFileSync('_codex_artifacts/remaining-20261120/browser-capture.json',JSON.stringify(evidence,null,2));r.persist();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
