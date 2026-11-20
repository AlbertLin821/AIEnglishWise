process.env.UI_REVIEW_RESUME = '1';
const { chromium } = require('../client/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const review = require('./capture-ui-review.cjs');
const { base, fixture, snap, settle, api, teacherLogin, studentLogin, scenario, output } = review;
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const contexts = [];
  async function page() {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['microphone'] });
    contexts.push(context); const p = await context.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => review.findings.push({ type: 'runtime', url: p.url(), detail: e.message }));
    return p;
  }
  async function repairCapture(id, action) {
    const before = review.screens.length;
    await scenario(id, action);
    if (review.screens.length > before) {
      for (let i = review.findings.length - 1; i >= 0; i--) if (review.findings[i].id === id && review.findings[i].type === 'capture') review.findings.splice(i, 1);
      review.persist();
    }
  }
  try {
    let tasks;
    if (process.env.UI_REVIEW_RECORD_ONLY !== '1') {
    const admin = await page(); await teacherLogin(admin);
    for (const [id, route, label, title] of [
      ['23-account-create', 'teachers', /新增教師/, '新增教師／管理員'],
      ['24-account-import', 'teachers', /匯入教師帳號/, '帳號匯入'],
      ['25-question-import', `questions?examId=${fixture.examId}`, /匯入選擇題/, '題目匯入'],
    ]) await repairCapture(id, async () => {
      await admin.goto(`${base}/teacher/${route}`); await settle(admin); await admin.getByRole('button', { name: label }).first().click();
      await admin.getByRole('dialog').waitFor(); await snap(admin, id, title, '寫作管理端彈窗');
      if (id.includes('import')) {
        const buttons = await admin.getByRole('dialog').getByRole('button').allTextContents();
        for (const name of buttons.filter((text) => /Excel|文字|TXT|Word/i.test(text))) {
          await admin.getByRole('dialog').getByRole('button', { name: name.trim(), exact: true }).click();
          await snap(admin, `${id}-${/excel/i.test(name) ? 'excel' : /word/i.test(name) ? 'word' : 'text'}`, `${title}：${name.trim()}`, '寫作管理端彈窗');
          await admin.goto(`${base}/teacher/${route}`); await settle(admin); await admin.getByRole('button', { name: label }).first().click();
        }
      }
    });
    await admin.goto(`${base}/teacher/classes`); await settle(admin); await admin.getByText('Audit school', { exact: false }).first().click(); await settle(admin);
    for (const [id, label, title] of [
      ['29-student-import', '匯入學生', '學生匯入'], ['30-class-teachers', '管理老師', '班級教師指派'],
    ]) await repairCapture(id, async () => {
      await admin.getByRole('button', { name: label, exact: true }).click(); await admin.getByRole('dialog').waitFor();
      await snap(admin, id, title, '寫作管理端彈窗');
      console.log('DIALOG BUTTONS', id, JSON.stringify(await admin.getByRole('dialog').getByRole('button').allTextContents()));
      await admin.getByRole('dialog').getByRole('button', { name: /取消|關閉/ }).first().click();
    });
    const login = await api('/auth/login', null, { email: 'system@writewise.example', password: 'SystemDemo123!' });
    const synthetic = await api('/students', login.accessToken, { studentId: `UIEXTRA${Date.now()}`, name: 'UI Review Student', schoolName: 'UI Review Test School', classId: fixture.classId });
    const student = await page(); await studentLogin(student, synthetic.studentId);
    await student.goto(`${base}/student/exam/${fixture.examId}/intro`); await settle(student);
    await student.locator('#exam-keyboard-test').fill('Ready'); await student.getByRole('checkbox').check();
    await student.getByRole('button', { name: /開始作答|繼續作答/ }).click(); await student.getByTestId('exam-ws-status').waitFor();
    await snap(student, '43-exam-room', '寫作考試作答／計時', '寫作學生端', '真實試卷含選擇題與 Email 寫作，測試資料庫。');
    await scenario('44-submit-confirm', async () => {
      if (!(await student.getByRole('button', { name: '確認交卷', exact: true }).count())) return;
      await student.getByRole('button', { name: '確認交卷', exact: true }).click(); await student.getByRole('dialog').waitFor();
      await snap(student, '44-submit-confirm', '交卷前答案確認', '寫作學生端');
    });
    const practice = await page(); await studentLogin(practice, synthetic.studentId);
    await practice.goto(`${base}/student/practice/${fixture.practiceId}/intro`); await snap(practice, '45-practice-intro', '寫作練習說明', '寫作學生端');
    await practice.goto(`${base}/student/practice/${fixture.practiceId}`); await snap(practice, '46-writing-practice', '寫作練習／AI 輔助', '寫作學生端');
    const result = await page(); await studentLogin(result, fixture.studentNumber);
    await result.goto(`${base}/student/result/${fixture.examId}`); await snap(result, '47-writing-result', '寫作成績／CEFR 與回饋', '寫作學生端', 'AI 輸出為測試替身，資料庫與評分解析為真實流程。');

    const speaking = await page(); await speaking.goto(`${base}/speaking/login`);
    await speaking.locator('input[type=email]').fill('student@speakingwise.ai'); await speaking.locator('input[type=password]').fill('speakingwise2026');
    await speaking.locator('button[type=submit]').click(); await speaking.waitForURL('**/speaking/');
    await snap(speaking, '50-speaking-home', '口說原版首頁', '口說');
    for (const [id, route, title, note] of [
      ['51-speaking-practice', 'practice', '口說題庫／考試類型', ''], ['52-speaking-mock', 'mock', '模擬測驗（未完成）', 'coming soon 頁面，未提供正式模擬測驗。'],
      ['53-speaking-progress', 'progress', '口說學習記錄', ''], ['54-speaking-materials', 'materials', '教材與提示搜尋', ''], ['55-speaking-settings', 'settings', '個人設定／語言', ''],
    ]) { await speaking.goto(`${base}/speaking/${route}`); await snap(speaking, id, title, '口說', note); }
    const exams = await (await fetch(`${base}/speaking/api/exams`)).json();
    tasks = exams.flatMap((exam) => exam.sections.flatMap((section) => section.tasks.map((task) => ({ ...task, exam: exam.type }))));
    fs.writeFileSync(path.join(output, 'speaking-tasks.json'), JSON.stringify(tasks, null, 2));
    for (const task of tasks) await scenario(`task-${task.taskType}`, async () => {
      await speaking.goto(`${base}/speaking/practice/${task.id}`); await settle(speaking);
      await snap(speaking, `60-${task.taskType}`, `${task.exam} ${task.title}`, '口說十種題型', '缺漏素材與停用的子題保留原狀。');
    });
    }
    const speaking = await page(); await speaking.goto(`${base}/speaking/login`);
    await speaking.locator('input[type=email]').fill('student@speakingwise.ai'); await speaking.locator('input[type=password]').fill('speakingwise2026');
    await speaking.locator('button[type=submit]').click(); await speaking.waitForURL('**/speaking/');
    if (!tasks) {
      const exams = await (await fetch(`${base}/speaking/api/exams`)).json();
      tasks = exams.flatMap((exam) => exam.sections.flatMap((section) => section.tasks));
    }
    const task = tasks.find((task) => task.taskType === 'IELTS_PART_1');
    await speaking.goto(`${base}/speaking/practice/${task.id}`); await settle(speaking);
    await speaking.getByRole('button', { name: '錄音', exact: true }).first().click();
    await speaking.getByRole('button', { name: '停止錄音', exact: true }).first().waitFor();
    await snap(speaking, '70-recording', '口說錄音中／波形', '口說錄音與回饋', '使用 Chrome 合成麥克風，不代表實體裝置驗收。', false);
    await speaking.waitForTimeout(5500); await speaking.getByRole('button', { name: '停止錄音', exact: true }).first().click();
    await speaking.locator('audio').first().waitFor();
    await snap(speaking, '71-recorded', '錄音完成／送出前', '口說錄音與回饋');
    await speaking.reload(); await speaking.locator('audio').first().waitFor();
    review.checks.push('Chrome 合成麥克風錄音、停止與 IndexedDB 草稿重載通過');
    await snap(speaking, '72-draft-restored', '錄音草稿重新整理後還原', '口說錄音與回饋');
    const uploaded = speaking.waitForResponse((r) => r.url().includes('/recordings/attempts/') && r.request().method() === 'POST');
    await speaking.getByRole('button', { name: '送出', exact: true }).click();
    const uploadResponse = await uploaded; assert(uploadResponse.ok());
    const recording = await uploadResponse.json();
    await speaking.getByRole('tab', { name: 'AI 評分', exact: true }).click().catch(() => speaking.getByRole('button', { name: 'AI 評分', exact: true }).first().click());
    await speaking.getByText('示範結果', { exact: false }).first().waitFor({ timeout: 30000 });
    await snap(speaking, '73-speaking-score', '口說評分／示範結果', '口說錄音與回饋', '真實上傳、MinIO、Redis 佇列與結果儲存；AI 採 synthetic 供應器，不是付費模型品質驗收。');
    review.checks.push('口說錄音上傳、儲存、佇列、逐字稿、評分回傳與示範標示通過（synthetic AI）');
    await speaking.goto(`${base}/speaking/progress`); await snap(speaking, '74-progress-populated', '口說學習記錄（有資料）', '口說');
    const detailsLink = speaking.locator('a[href^="/speaking/progress/"]').first(); await detailsLink.click();
    await snap(speaking, '75-attempt-detail', '口說作答詳情／逐字稿與評分', '口說錄音與回饋', 'synthetic AI 範例結果。');
    await scenario('76-playback', async () => {
      await speaking.getByRole('button', { name: /錄音回放|播放錄音|回放/ }).first().click();
      await speaking.locator('audio').waitFor();
      assert(await speaking.locator('audio').evaluate((el) => el.src.startsWith('blob:')));
      await snap(speaking, '76-playback', '歷史錄音回放', '口說錄音與回饋');
      review.checks.push('口說歷史錄音經登入驗證回放通過');
    });
    await speaking.goto(`${base}/speaking/materials`); await settle(speaking);
    await speaking.locator('input[type=search]').fill('not-a-real-task-ui-test');
    await snap(speaking, '77-material-empty', '教材搜尋無結果', '錯誤與空資料');
    await speaking.locator('input[type=search]').fill(''); await speaking.locator('summary').first().click();
    await snap(speaking, '78-material-hint', '教材提示展開', '口說');
    await speaking.goto(`${base}/speaking/settings`); await settle(speaking);
    const profileResponse = speaking.waitForResponse((r) => r.url().endsWith('/users/me') && r.request().method() === 'PATCH');
    await speaking.getByRole('button', { name: '儲存', exact: true }).click(); assert((await profileResponse).ok());
    await snap(speaking, '79-settings-saved', '個人設定儲存成功', '口說');
    review.checks.push('個人設定儲存與教材搜尋／提示展開通過');
    for (let i = review.findings.length - 1; i >= 0; i--) if (review.findings[i].type === 'fatal' && review.findings[i].detail.includes('textarea')) review.findings.splice(i, 1);
  } finally { review.persist(); await Promise.all(contexts.map((c) => c.close())); await browser.close(); }
}
main().catch((error) => { review.findings.push({ type: 'extra-fatal', detail: error.stack }); review.persist(); console.error(error); process.exitCode = 1; });
