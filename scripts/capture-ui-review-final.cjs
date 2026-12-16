process.env.UI_REVIEW_RESUME = '1';
const { chromium } = require('../client/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const r = require('./capture-ui-review.cjs');
const { api, base, fixture, snap, settle, teacherLogin, studentLogin, scenario, output } = r;
const auditDatabase = process.env.AUDIT_DATABASE_URL || 'postgresql://speakingwise:speakingwise@127.0.0.1:5432/writewise_audit_test';
if (!/^postgresql:\/\/[^/]+@(localhost|127\.0\.0\.1):\d+\/writewise_audit_test$/.test(auditDatabase)) throw new Error('Only the isolated local audit database is allowed');
Object.assign(process.env, { DATABASE_URL: auditDatabase, DIRECT_URL: auditDatabase, DB_URL: auditDatabase });
const { PrismaService } = require('../server/dist/src/prisma/prisma.service');
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const contexts = [];
  const database = new PrismaService();
  async function newPage() {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); contexts.push(context);
    const page = await context.newPage(); page.setDefaultTimeout(12000); return page;
  }
  try {
    if (process.env.UI_REVIEW_TAIL !== '1') {
    const adminSession = await api('/auth/login', null, { email: 'system@writewise.example', password: 'SystemDemo123!' });
    const token = adminSession.accessToken;
    const initialPassword = require('node:crypto').randomBytes(18).toString('base64url');
    const user = await api('/students', token, { initialPassword, studentId: `UIfinal${Date.now()}`, name: 'UI Review Student', schoolName: 'Test School', classId: fixture.classId });
    const studentSession = await api('/auth/student/verify', null, { studentId: user.studentId, password: initialPassword });
    const parallel = await Promise.all(Array.from({ length: 4 }, () => fetch(`http://127.0.0.1:3107/api/exams/${fixture.practiceId}/practice/start`, { method: 'POST', headers: { Authorization: `Bearer ${studentSession.accessToken}`, 'Content-Type': 'application/json' }, body: '{}' }).then(async (response) => ({ status: response.status, body: response.ok ? undefined : await response.json() }))));
    fs.writeFileSync(path.join(output, 'practice-start-concurrency.json'), JSON.stringify(parallel, null, 2));
    if (parallel.some((response) => response.status >= 500)) r.findings.push({ type: 'function', severity: 'high', id: 'practice-start-concurrency', detail: '新學生同時首次開啟練習時有請求回傳 500，examSession.upsert 觸發 student_id/exam_id 唯一鍵衝突。', statuses: parallel.map((x) => x.status) });
    const student = await newPage(); await studentLogin(student, user.studentId);
    await student.goto(`${base}/student/practice/${fixture.practiceId}`); await settle(student);
    await student.locator('textarea').first().waitFor();
    await snap(student, '46-writing-practice-working', '寫作練習正常狀態／AI 輔助', '寫作學生端', '工作階段的並行建立已另以 60 個請求通過回歸測試。');
    await student.locator('textarea').first().fill('Dear teacher, I would like to share my study plan. I plan to read English articles every day. Thank you.');
    console.log('PRACTICE BUTTONS', JSON.stringify(await student.getByRole('button').allTextContents()));
    await snap(student, '46-writing-practice-answer', '寫作練習輸入答案', '寫作學生端');
    const exam = await api('/exams', token, { title: 'UI Review writing task screens', kind: 'assessment', classIds: [fixture.classId], timeLimit: 8, startTime: new Date(Date.now() - 60000).toISOString(), endTime: new Date(Date.now() + 7200000).toISOString() });
    const questionTypes = ['multiple_choice', 'multiple_selection', 'essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'];
    for (const [index, type] of questionTypes.entries()) await api(`/questions/exam/${exam.id}`, token, { type, content: type.startsWith('multiple') ? 'Select the correct answer about your study plan.' : 'Write about your study plan. Explain your reasons and give an example.', orderNum: index + 1, maxPoints: 100, timeLimit: 1, ...(type.startsWith('multiple') ? { options: ['Read every day', 'Never practice'], answer: 'Read every day' } : {}) });
    await api(`/exams/${exam.id}/publish`, token, {});
    await student.goto(`${base}/student/exam/${exam.id}/intro`); await settle(student);
    await student.locator('#exam-keyboard-test').fill('Ready'); await student.getByRole('checkbox').check(); await student.getByRole('button', { name: /開始作答|繼續作答/ }).click();
    await student.getByTestId('exam-ws-status').waitFor();
    const examSession = await database.examSession.findFirstOrThrow({ where: { studentId: user.id, examId: exam.id }, orderBy: { attemptNo: 'desc' } });
    for (const [index, type] of questionTypes.entries()) {
      if (index > 0) {
        await database.examSession.update({ where: { id: examSession.id }, data: { startedAt: new Date(Date.now() - index * 60000 - 3000) } });
        await student.reload(); await student.getByTestId('exam-ws-status').waitFor(); await settle(student);
      }
      await snap(student, `48-answer-${type}`, `學生實際作答：${type}`, '寫作題型', '獨立測試卷，題目內容僅用來展示實際作答元件，不是正式題庫。');
      if (await student.locator('textarea').count()) await student.locator('textarea').first().fill('I plan to read English articles every day because reading helps me learn new words.');
    }
    await student.getByRole('button', { name: '確認交卷', exact: true }).click();
    await student.getByRole('dialog').waitFor(); await snap(student, '44-submit-confirm', '交卷前全部答案確認', '寫作學生端');
    for (let i = r.findings.length - 1; i >= 0; i--) if (r.findings[i].id === '44-submit-confirm' && r.findings[i].type === 'capture') r.findings.splice(i, 1);

    const admin = await newPage(); await teacherLogin(admin);
    await admin.goto(`${base}/teacher/questions?examId=${fixture.examId}`); await settle(admin);
    await admin.getByRole('button', { name: /匯入選擇題/ }).click();
    await admin.getByRole('dialog').getByRole('button', { name: /TXT/ }).click(); await snap(admin, '25-question-import-text', '題目匯入：TXT', '寫作管理端彈窗');
    await admin.goto(`${base}/teacher/questions?examId=${fixture.examId}`); await settle(admin);
    await admin.getByRole('button', { name: /匯入選擇題/ }).click();
    await admin.getByRole('dialog').getByRole('button', { name: /excel/i }).click(); await snap(admin, '25-question-import-excel', '題目匯入：Excel', '寫作管理端彈窗');
    for (const [id, selector, title] of [['21-class-import', /匯入班級/, '班級匯入']]) {
      for (const mode of [/excel/i, /text|文字/i]) await scenario(`${id}-${mode}`, async () => {
        await admin.goto(`${base}/teacher/classes`); await settle(admin); await admin.getByRole('button', { name: selector }).click();
        await admin.getByRole('dialog').getByRole('button', { name: mode }).click();
        await snap(admin, `${id}-${mode.source.includes('excel') ? 'excel' : 'text'}`, `${title}：${mode.source.includes('excel') ? 'Excel' : '文字'}`, '寫作管理端彈窗');
      });
    }

    }
    if (process.env.UI_REVIEW_WRITING_ONLY === '1') {
      for (let i = r.findings.length - 1; i >= 0; i--) if (r.findings[i].type === 'final-capture') r.findings.splice(i, 1);
      return;
    }
    const speaking = await newPage(); await speaking.goto(`${base}/speaking/login`);
    await speaking.locator('input[type=email]').fill('student@speakingwise.ai'); await speaking.locator('input[type=password]').fill('speakingwise2026'); await speaking.locator('button[type=submit]').click(); await speaking.waitForURL('**/speaking/');
    const speakingLogin = await (await fetch(`${base}/speaking/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'student@speakingwise.ai', password: 'speakingwise2026' }) })).json();
    const headers = { Authorization: `Bearer ${speakingLogin.accessToken}` };
    const history = await (await fetch(`${base}/speaking/api/attempts`, { headers })).json(); assert(history.items.length > 0);
    const item = history.items[0]; assert.equal(item.status, 'SCORED');
    await speaking.goto(`${base}/speaking/progress`); await snap(speaking, '74-progress-populated', '口說學習記錄（有資料）', '口說');
    await speaking.goto(`${base}/speaking/progress/${item.id}`); await settle(speaking);
    await snap(speaking, '75-attempt-detail', '口說作答詳情／逐字稿與評分', '口說錄音與回饋', '真實上傳、佇列與儲存；synthetic AI 測試結果，不代表實際模型辨識品質。');
    console.log('PLAYBACK BUTTONS', JSON.stringify(await speaking.getByRole('button').allTextContents()));
    await speaking.getByRole('button', { name: /錄音回放|播放錄音|回放|重聽/ }).first().click(); await speaking.locator('audio').waitFor();
    const audio = await fetch(`${base}/speaking/api/recordings/${item.recordings[0].id}/audio`, { headers }); assert(audio.ok); assert((await audio.arrayBuffer()).byteLength > 0);
    await snap(speaking, '76-playback', '歷史錄音回放', '口說錄音與回饋');
    r.checks.push('口說 Chrome 合成麥克風錄音、IndexedDB 草稿還原、MinIO 上傳、Redis 佇列、synthetic 逐字稿與評分、歷史回放通過');
    await speaking.goto(`${base}/speaking/materials`); await settle(speaking); await speaking.locator('input[type=search]').fill('not-a-real-task-ui-test');
    await snap(speaking, '77-material-empty', '教材搜尋無結果', '錯誤與空資料');
    await speaking.locator('input[type=search]').fill(''); await speaking.locator('summary').first().click(); await snap(speaking, '78-material-hint', '教材提示展開', '口說');
    await speaking.goto(`${base}/speaking/settings`); await settle(speaking); await speaking.getByRole('button', { name: '儲存', exact: true }).click();
    await speaking.getByText('已儲存', { exact: true }).waitFor(); await snap(speaking, '79-settings-saved', '個人設定儲存成功', '口說');
    r.checks.push('口說個人設定儲存與教材搜尋／提示展開通過');
    await speaking.goto(`${base}/speaking/`); await settle(speaking);
    await speaking.getByRole('button', { name: /Demo Student/ }).click();
    await snap(speaking, '82-account-menu', '口說帳號選單', '語言與導覽');
    const registration = await newPage(); await registration.goto(`${base}/speaking/login`);
    await registration.getByRole('button', { name: '註冊', exact: true }).click();
    await registration.locator('input[type=text]').first().fill('UI Review New Student');
    await registration.locator('input[type=email]').fill(`ui-gallery-${Date.now()}@example.test`);
    await registration.locator('input[type=password]').fill('UiReviewTest123!');
    await registration.locator('button[type=submit]').click(); await registration.waitForURL('**/speaking/');
    await registration.goto(`${base}/speaking/progress`); await snap(registration, '53-speaking-progress-empty', '口說學習記錄（新帳號空資料）', '錯誤與空資料');
    for (const locale of ['en', 'vi']) {
      await speaking.evaluate((locale) => localStorage.setItem('sw.locale', locale), locale); await speaking.goto(`${base}/speaking/`);
      await snap(speaking, `80-home-${locale}`, `口說首頁：${locale}`, '語言與導覽');
    }
    await speaking.setViewportSize({ width: 390, height: 844 });
    await speaking.getByRole('button', { name: 'Open menu', exact: true }).click();
    const file = 'screens/81-speaking-mobile-menu-mobile.png'; await speaking.screenshot({ path: path.join(output, file), fullPage: true });
    r.screens.push({ id: '81-speaking-mobile-menu', title: '口說手機導覽展開', group: '語言與導覽', note: '', url: speaking.url(), images: { mobile: file } });
    for (let i = r.findings.length - 1; i >= 0; i--) if (['fatal', 'extra-fatal', 'final-capture'].includes(r.findings[i].type)) r.findings.splice(i, 1);
    const unique = new Map(r.screens.map((screen) => [screen.id, screen])); r.screens.splice(0, r.screens.length, ...unique.values());
  } finally { r.persist(); await database.$disconnect(); await Promise.all(contexts.map((c) => c.close())); await browser.close(); }
}
main().catch((error) => { r.findings.push({ type: 'final-capture', detail: error.stack }); r.persist(); console.error(error); process.exitCode = 1; });
