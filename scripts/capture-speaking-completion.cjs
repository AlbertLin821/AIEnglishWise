process.env.UI_REVIEW_RESUME = '1';
const { chromium } = require('../client/node_modules/playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const r = require('./capture-ui-review.cjs');
const fixture = JSON.parse(fs.readFileSync('_codex_artifacts/ui-review/speaking-completion-checks.json')).fixture;
const errors = [];
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  async function login(email) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['microphone'] });
    const page = await context.newPage(); page.setDefaultTimeout(12000); page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(r.base + '/speaking/login');
    await page.locator('input[type=email]').fill(email); await page.locator('input[type=password]').fill(fixture.password);
    await page.getByRole('button', { name: '登入', exact: true }).click(); await page.waitForURL('**/speaking/'); return page;
  }
  try {
    const student = await login(fixture.studentEmail);
    await student.goto(r.base + '/speaking/mock');
    await student.getByRole('button', { name: '開始測驗', exact: true }).first().waitFor();
    await r.snap(student, '52-speaking-mock', '口說模擬測驗／選卷與歷史', '口說學習', '提供真實場次、限時子題、續考與整卷交卷。自編練習素材並非官方試題。');
    await student.goto(r.base + `/speaking/mock?session=${fixture.sessionId}`);
    await student.getByText('已交卷', { exact: true }).waitFor();
    await r.snap(student, '83-mock-submitted', '口說整卷交卷結果／未作答標記', '口說測驗', '真實隔離測試場次，AI 使用 synthetic provider。');
    await student.goto(r.base + '/speaking/mock');
    await student.getByRole('button', { name: '開始測驗', exact: true }).first().click();
    await student.locator('progress').waitFor();
    const sessionUrl = student.url();
    await r.snap(student, '84-mock-active', '口說限時測驗／計時與鎖題', '口說測驗', '倒數以伺服器時間為準，重新整理不會重設。');
    await student.reload(); await student.locator('progress').waitFor(); assert.equal(student.url(), sessionUrl);
    await r.snap(student, '85-mock-resumed', '口說測驗重新整理續考', '口說測驗');
    await student.goto(r.base + '/speaking/progress');
    await student.getByRole('heading', { name: '學習統計', exact: true }).waitFor();
    await student.getByText('示範 AI 產生的結果不納入學習統計。連接正式評分服務後，這裡會顯示實際表現。').waitFor();
    await r.snap(student, '86-learning-statistics', '口說學習統計／示範分數排除', '口說學習', '沒有正式評分時明示空資料，不顯示虛構趨勢。');
    if (await student.getByText('這是介面驗證用資料，並非實際學生表現。', { exact: true }).isVisible()) {
      await r.snap(student, '92-learning-trends', '學習趨勢／題型統計／重做比較（測試資料）', '口說學習', '隔離資料庫內明確標記的 UI fixture，用來展示統計介面，並非正式學生或正式 AI 的表現。');
      await r.snap(student, '53-speaking-progress', '口說學習記錄與統計', '口說學習', '包含 UI fixture，畫面內已明示為介面測試資料。');
      await r.snap(student, '74-progress-populated', '口說學習記錄／有資料與分頁', '口說學習', '包含 UI fixture，畫面內已明示為介面測試資料。');
    }
    const tasks = JSON.parse(fs.readFileSync('_codex_artifacts/ui-review/speaking-tasks.json'));
    const list = Array.isArray(tasks) ? tasks : Object.values(tasks);
    // Current task ids come from the API because seed ids differ between environments.
    const exams = await fetch('http://127.0.0.1:3003/api/exams').then((response) => response.json());
    for (const exam of exams.filter((item) => !item.name.startsWith('Completion'))) for (const section of exam.sections) for (const task of section.tasks) {
      await student.goto(r.base + '/speaking/practice/' + task.id); await student.getByRole('heading', { name: task.title, exact: true }).waitFor();
      await r.snap(student, `60-${task.taskType}`, `${exam.type} ${task.title}`, '口說題型', '已補齊自編題目素材、分層提示與英文音檔；非官方試題。');
      if (task.taskType === 'READ_ALOUD') {
        await student.getByText('分段重聽', { exact: true }).click();
        await r.snap(student, '87-question-audio-segments', '題目音檔／分段重聽', '口說學習', '預生成英文語音檔，不需要每次呼叫付費 AI。');
        const button = student.getByRole('button', { name: '題目音訊', exact: true }).first(); await button.click();
        await student.waitForTimeout(300);
      }
    }
    const teacher = await login(fixture.teacherEmail);
    await teacher.goto(r.base + '/speaking/teaching'); await teacher.getByRole('button', { name: '學生與學習紀錄', exact: true }).first().waitFor();
    await r.snap(teacher, '88-speaking-teacher', '口說教師／班級與學生管理', '口說管理');
    await teacher.getByRole('button', { name: '學生與學習紀錄', exact: true }).first().click();
    await teacher.getByRole('button', { name: '下載班級成績 CSV' }).waitFor();
    await r.snap(teacher, '89-speaking-class-results', '口說班級成績／分頁與 CSV', '口說管理', '只顯示該教師所管理的班級資料。');
    const csvDownload = teacher.waitForEvent('download'); await teacher.getByRole('button', { name: '下載班級成績 CSV' }).click();
    assert(fs.readFileSync(await (await csvDownload).path(), 'utf8').includes(fixture.studentEmail));
    const next = teacher.getByRole('button', { name: '下一頁', exact: true });
    if (await next.isVisible()) { await next.click(); await r.settle(teacher); await r.snap(teacher, '93-speaking-class-next-page', '口說班級成績／下一頁', '口說管理', '使用明示的 UI 測試資料驗證 50 筆分頁。'); }
    await teacher.getByRole('button', { name: '編輯', exact: true }).first().click();
    await teacher.getByRole('textbox', { name: /名稱/ }).fill('Reviewed completion class');
    await teacher.getByRole('button', { name: '儲存', exact: true }).filter({ visible: true }).first().click(); await teacher.getByText('Reviewed completion class', { exact: true }).first().waitFor();
    const admin = await login(fixture.adminEmail);
    await admin.goto(r.base + '/speaking/teaching'); await admin.getByRole('button', { name: '題庫編輯', exact: true }).click(); await admin.getByRole('heading', { name: '題庫編輯', exact: true }).waitFor();
    await r.snap(admin, '90-speaking-admin', '口說管理員／題庫與角色管理', '口說管理');
    const taskSelect = admin.getByRole('combobox', { name: '題庫編輯', exact: true });
    const existing = await taskSelect.locator('option').nth(1).getAttribute('value'); await taskSelect.selectOption(existing);
    await admin.getByText('分層提示', { exact: true }).click();
    await r.snap(admin, '91-speaking-task-editor', '口說題庫編輯／素材、計時及三語提示', '口說管理');
    await admin.getByRole('button', { name: '儲存', exact: true }).filter({ visible: true }).first().click(); await admin.getByText('已儲存', { exact: true }).waitFor();
    await admin.getByRole('button', { name: '帳號角色', exact: true }).click();
    await admin.getByRole('heading', { name: '帳號角色', exact: true }).waitFor();
    await r.snap(admin, '94-speaking-role-management', '口說帳號角色／獨立工作區', '口說管理', '工作區保留於網址，班級、題庫與帳號角色分開呈現。');
    assert.deepEqual(errors, []);
    r.checks.push('新增口說模擬測驗、續考、統計、教師管理、題庫編輯與音訊介面瀏覽器檢查通過'); r.persist();
    console.log('PASS speaking completion browser checks');
  } finally { await browser.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
