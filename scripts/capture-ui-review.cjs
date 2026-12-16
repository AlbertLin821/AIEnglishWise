const { chromium } = require('../client/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const output = require('./fresh-review-paths.cjs').output;
const base = process.env.UI_REVIEW_URL || 'http://127.0.0.1:5192';
const fixture = JSON.parse(fs.readFileSync(path.join(root, '_codex_artifacts/full-site-audit/fixture.json')));
const previous = process.env.UI_REVIEW_RESUME === '1' && fs.existsSync(path.join(output, 'manifest.json')) ? JSON.parse(fs.readFileSync(path.join(output, 'manifest.json'))) : {};
const screens = previous.screens || [];
const findings = previous.findings || [];
const checks = previous.checks || [];
fs.mkdirSync(path.join(output, 'screens'), { recursive: true });
function persist() {
  const target = path.join(output, 'manifest.json');
  const temporary = path.join(output, `manifest-${process.pid}.tmp`);
  fs.writeFileSync(temporary, JSON.stringify({ generatedAt: new Date().toISOString(), base, screens, findings, checks }, null, 2));
  for (let attempt = 0; ; attempt++) {
    try { fs.renameSync(temporary, target); break; }
    catch (error) { if (attempt >= 9) throw error; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); }
  }
}
async function api(route, token, body, method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch(`http://127.0.0.1:3107/api${route}`, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert(response.ok, `${method} ${route}: ${response.status}`);
  return response.status === 204 ? null : response.json();
}
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 7000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
}
async function snap(page, id, title, group, note = '', mobile = true) {
  await page.locator('main .spinner').first().waitFor({ state: 'hidden', timeout: 15000 });
  await page.locator('main [role="status"]').filter({ hasText: /載入|Loading|Đang tải/ }).first().waitFor({ state: 'hidden', timeout: 15000 });
  if (id === '31-teacher-overview') {
    assert(new URL(page.url()).pathname === '/teacher/overview', 'Role overview redirected before capture');
    assert(await page.locator('main .card').count(), 'Role overview has no dashboard content');
  }
  for (let i = findings.length - 1; i >= 0; i--) if (findings[i].id === id && findings[i].type === 'overflow') findings.splice(i, 1);
  await settle(page);
  if (id === '31-teacher-overview') await page.getByText('目前作答人數', { exact: true }).waitFor();
  const url = page.url();
  const variants = mobile ? [['desktop', 1440, 1000], ['mobile', 390, 844]] : [['desktop', 1440, 1000]];
  const item = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group, note, url, images: {}, visibleText: (await page.locator('body').innerText()).slice(0, 12000) };
  for (const [name, width, height] of variants) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (width < 700 && /^7[0-3]-/.test(id)) {
      const practiceTab = page.getByRole('tab', { name: '練習區', exact: true });
      if (await practiceTab.isVisible().catch(() => false)) await practiceTab.click();
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (overflow) findings.push({ id, title, viewport: name, type: 'overflow', detail: '整頁出現水平溢位' });
    const file = `screens/${id}-${name}.png`;
    await page.screenshot({ path: path.join(output, file), fullPage: true, animations: 'disabled' });
    item.images[name] = file;
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  screens.push(item); persist();
  console.log(`${screens.length}. ${id}: ${title}`);
}
async function scenario(id, action) {
  try { await action(); }
  catch (error) { findings.push({ id, type: 'capture', detail: error.message.slice(0, 1000) }); persist(); console.log(`CAPTURE FAILED ${id}: ${error.message.slice(0, 150)}`); }
}
async function teacherLogin(page, email = 'system@writewise.example', password = 'SystemDemo123!') {
  await page.goto(`${base}/teacher/login`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/teacher/overview');
}
async function studentLogin(page, studentId, password = process.env.E2E_AUDIT_PASSWORD) {
  await page.goto(`${base}/student/login`);
  await page.locator('input').first().fill(studentId);
  await page.locator('#student-password').fill(password);
  await page.locator('button[type=submit]').click();
  await page.getByRole('button', { name: '確認進入考試', exact: true }).click();
  await page.waitForURL('**/student/exams');
}
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const contexts = [];
  async function newPage() {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['microphone'] });
    contexts.push(context);
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    page.on('pageerror', (e) => { findings.push({ type: 'runtime', url: page.url(), detail: e.message }); persist(); });
    page.on('response', (r) => { if (r.status() >= 500 && r.url().includes('/api/')) findings.push({ type: 'api', url: r.url(), status: r.status() }); });
    return page;
  }
  try {
    const publicPage = await newPage();
    await publicPage.goto(base + '/speaking/login');
    await publicPage.locator('input[type=email]').waitFor();
    await snap(publicPage, '01-speaking-login', '共同入口／口說登入', '入口');
    await publicPage.goto(base + '/speaking/forgot-password');
    await snap(publicPage, '02-speaking-register', '口說忘記密碼（取代公開註冊）', '入口');
    await publicPage.goto(base + '/speaking/writing/login');
    await snap(publicPage, '03-writing-entry', '寫作身分選擇', '入口');
    for (const [id, route, title] of [
      ['04-student-login', '/student/login', '寫作學生登入'],
      ['05-teacher-login', '/teacher/login', '寫作老師登入'],
      ['06-forgot-password', '/teacher/forgot-password', '寫作忘記密碼'],
      ['07-reset-password', '/teacher/reset-password', '寫作重設密碼'],
    ]) { await publicPage.goto(base + route); await snap(publicPage, id, title, '入口'); }

    const admin = await newPage(); await teacherLogin(admin);
    const teacherRoutes = [
      ['10-overview', 'overview', '管理端總覽'], ['11-classes', 'classes', '班級管理'],
      ['12-exams', 'exams', '考卷管理'], ['13-questions', `questions?examId=${fixture.examId}`, '題目管理'],
      ['14-results', `results?classId=${fixture.classId}&examId=${fixture.examId}`, '成績管理'],
      ['15-result-detail', `result/${fixture.studentId}?examId=${fixture.examId}&sessionId=${fixture.sessionId}`, '學生作答詳情'],
      ['16-accounts', 'teachers', '教師與管理帳號'], ['17-system', 'system', '公告／系統管理'],
      ['18-cheat', 'cheat', '防作弊即時監控'], ['19-ai-queue', 'ai-queue', 'AI 評分佇列'],
    ];
    for (const [id, route, title] of teacherRoutes) {
      await scenario(id, async () => { await admin.goto(`${base}/teacher/${route}`); await snap(admin, id, title, '寫作管理端'); });
    }
    const dialogs = [
      ['20-class-create', 'classes', /新增班級|建立班級/, '新增班級'],
      ['21-class-import', 'classes', /匯入班級/, '班級匯入'],
      ['22-exam-create', 'exams', /新增考卷|建立考卷/, '新增考卷／AI 與計時設定'],
      ['23-account-create', 'teachers', /新增教師/, '新增教師／管理員'],
      ['24-account-import', 'teachers', /匯入教師帳號/, '帳號匯入'],
      ['25-question-import', `questions?examId=${fixture.examId}`, /匯入選擇題/, '題目匯入'],
    ];
    for (const [id, route, label, title] of dialogs) {
      await scenario(id, async () => {
        await admin.goto(`${base}/teacher/${route}`); await settle(admin);
        console.log('BUTTONS', id, JSON.stringify(await admin.getByRole('button').allTextContents()));
        await admin.getByRole('button', { name: label }).first().click();
        await admin.getByRole('dialog').waitFor(); await snap(admin, id, title, '寫作管理端彈窗');
      });
    }
    await scenario('26-question-add', async () => {
      await admin.goto(`${base}/teacher/questions?examId=${fixture.examId}`); await settle(admin);
      await admin.getByRole('button', { name: /單題新增|新增單題/ }).click();
      await snap(admin, '26-question-add', '單題新增／題型設定', '寫作管理端彈窗');
      const editor = admin.locator('.question-editor-form');
      const select = editor.locator('select').first();
      for (const option of await select.locator('option').evaluateAll((els) => els.map((el) => ({ value: el.value, text: el.textContent })))) {
        await select.selectOption(option.value);
        await snap(admin, `26-question-type-${option.value}`, `題目編輯：${option.text}`, '寫作題型');
      }
    });
    await admin.goto(`${base}/teacher/classes`); await settle(admin);
    console.log('CLASS LINKS', JSON.stringify(await admin.locator('main').getByRole('button').allTextContents()));
    await scenario('27-students', async () => {
      await admin.getByText('Audit school', { exact: false }).first().click();
      await snap(admin, '27-students', '班級內學生名單', '寫作管理端');
      for (const [id, label, title] of [
        ['28-student-create', /新增學生/, '新增學生'], ['29-student-import', /匯入學生/, '學生匯入'], ['30-class-teachers', /管理教師|管理老師/, '班級教師指派'],
      ]) {
        await scenario(id, async () => {
          await admin.getByRole('button', { name: label }).first().click();
          await snap(admin, id, title, '寫作管理端彈窗');
          const cancel = admin.getByRole('dialog').getByRole('button', { name: /取消|關閉/ }).first();
          await cancel.click();
        });
      }
    });

    const teacher = await newPage(); await teacherLogin(teacher, 'teacher@writewise.example', 'TeacherDemo123!');
    await snap(teacher, '31-teacher-overview', '教師角色總覽（權限差異）', '寫作管理端');
    const viewer = await newPage(); await viewer.goto(base+'/teacher/login'); await viewer.locator('input[type=email]').fill('viewer@writewise.example'); await viewer.locator('input[type=password]').fill('ViewerDemo123!'); await viewer.locator('button[type=submit]').click(); await viewer.getByRole('alert').first().waitFor();
    await snap(viewer, '32-viewer-overview', '舊 viewer 登入已停用，目前僅 admin／teacher／student', '帳號安全', '本輪實際嘗試已停用舊角色登入，展示目前拒絕登入提示，不再保留已移除的角色首頁。');

    const adminSession = await api('/auth/login', null, { email: 'system@writewise.example', password: 'SystemDemo123!' });
    const initialPassword = require('node:crypto').randomBytes(18).toString('base64url');
    const uiStudent = await api('/students', adminSession.accessToken, { initialPassword, studentId: `UI${Date.now()}`, name: 'UI Review Student', schoolName: 'UI Review Test School', classId: fixture.classId });
    const student = await newPage();
    await student.goto(`${base}/student/login`); await student.locator('input').first().fill(uiStudent.studentId); await student.locator('input[type=password]').fill(initialPassword);
    await student.locator('button[type=submit]').click(); await student.getByRole('button', { name: '確認進入考試', exact: true }).waitFor();
    await snap(student, '40-student-confirm', '學生資料確認', '寫作學生端');
    await student.getByRole('button', { name: '確認進入考試', exact: true }).click();
    await student.waitForURL('**/student/exams'); await snap(student, '41-student-exams', '學生考試與練習列表', '寫作學生端');
    await student.goto(`${base}/student/exam/${fixture.examId}/intro`); await settle(student);
    await snap(student, '42-exam-intro', '考前說明／英文輸入法確認', '寫作學生端');
    await student.locator('#exam-keyboard-test').fill('Ready'); await student.getByRole('checkbox').check();
    await student.getByRole('button', { name: /開始作答|繼續作答/ }).click();
    await student.getByTestId('exam-ws-status').waitFor();
    if (await student.locator('textarea').count()) await student.locator('textarea').first().fill('This is a UI review answer in the isolated test database.');
    await snap(student, '43-exam-room', '寫作考試作答／計時', '寫作學生端', '使用獨立測試學生與測驗資料。');
    await scenario('44-submit-confirm', async () => {
      if (!(await student.getByRole('button', { name: '確認交卷', exact: true }).count())) return;
      await student.getByRole('button', { name: '確認交卷', exact: true }).click();
      await student.getByRole('dialog').waitFor(); await snap(student, '44-submit-confirm', '交卷前答案確認', '寫作學生端');
      await student.getByRole('dialog').getByRole('button', { name: /返回|取消|繼續/ }).first().click();
    });
    const practiceStudent = await newPage(); await studentLogin(practiceStudent, uiStudent.studentId, initialPassword);
    await practiceStudent.goto(`${base}/student/practice/${fixture.practiceId}/intro`); await settle(practiceStudent);
    await snap(practiceStudent, '45-practice-intro', '寫作練習說明', '寫作學生端');
    await practiceStudent.goto(`${base}/student/practice/${fixture.practiceId}`); await settle(practiceStudent);
    await snap(practiceStudent, '46-writing-practice', '寫作練習／AI 輔助', '寫作學生端');
    const resultStudent = await newPage(); await studentLogin(resultStudent, fixture.studentNumber);
    await resultStudent.goto(`${base}/student/result/${fixture.examId}`);
    await snap(resultStudent, '47-writing-result', '寫作成績／CEFR 與回饋', '寫作學生端', 'AI 供應商輸出為測試替身，資料庫、解析與分數儲存為真實流程。');

    if(process.env.UI_REVIEW_WRITING_ONLY === '1') return;
    const speaking = await newPage(); await speaking.goto(`${base}/speaking/login`);
    await speaking.locator('input[type=email]').fill('student@speakingwise.ai');
    await speaking.locator('input[type=password]').fill('speakingwise2026'); await speaking.locator('button[type=submit]').click();
    await speaking.waitForURL('**/speaking/');
    await snap(speaking, '50-speaking-home', '口說原版首頁', '口說');
    for (const [id, route, title, note] of [
      ['51-speaking-practice', 'practice', '口說題庫／考試類型', ''],
      ['52-speaking-mock', 'mock', '模擬測驗（未完成）', '此頁是 coming soon，沒有正式測驗流程。'],
      ['53-speaking-progress', 'progress', '口說學習記錄', ''],
      ['54-speaking-materials', 'materials', '教材與提示搜尋', ''],
      ['55-speaking-settings', 'settings', '個人設定／介面語言', ''],
    ]) { await speaking.goto(`${base}/speaking/${route}`); await snap(speaking, id, title, '口說', note); }
    const exams = await (await fetch(`${base}/speaking/api/exams`)).json();
    const tasks = exams.flatMap((exam) => exam.sections.flatMap((section) => section.tasks.map((task) => ({ ...task, exam: exam.type }))));
    fs.writeFileSync(path.join(output, 'speaking-tasks.json'), JSON.stringify(tasks, null, 2));
    for (const task of tasks) {
      await scenario(`task-${task.taskType}`, async () => {
        await speaking.goto(`${base}/speaking/practice/${task.id}`);
        await speaking.locator('main').waitFor(); await settle(speaking);
        await snap(speaking, `60-${task.taskType}`, `${task.exam} ${task.title}`, '口說十種題型', '畫面中的缺漏素材、停用子題與計時狀態會原樣保留。');
      });
    }
    checks.push('所有主要路由與十種口說題型擷取；主要寫作彈窗及編輯器實際開啟');
    persist();
  } finally { await Promise.all(contexts.map((context) => context.close())); await browser.close(); persist(); }
}
module.exports = { snap, settle, scenario, api, teacherLogin, studentLogin, output, base, fixture, screens, findings, checks, persist };
if (require.main === module) main().catch((error) => { findings.push({ type: 'fatal', detail: error.stack }); persist(); console.error(error); process.exitCode = 1; });
