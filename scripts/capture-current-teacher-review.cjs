const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../client/node_modules/playwright');

const root = path.resolve(__dirname, '..');
const output = path.join(root, '_codex_artifacts/teacher-review-current');
const origin = 'http://127.0.0.1:5196';
const screens = [];
const failures = [];
fs.mkdirSync(path.join(output, 'screens'), { recursive: true });

function persist() {
  fs.writeFileSync(path.join(output, 'catalog.json'), JSON.stringify({ capturedAt: new Date().toISOString(), screens, failures }, null, 2));
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
}

async function capture(page, title, group, note = '') {
  await settle(page);
  const id = `current-${String(screens.length + 1).padStart(3, '0')}`;
  const item = { id, title, group, note: `本輪從目前網站重新擷取。${note}`, capturedAt: new Date().toISOString(), images: {}, issues: [], keys: [], beforeImages: {}, url: '', liveUrl: '' };
  for (const [variant, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(100);
    await page.evaluate(() => scrollTo(0, 0));
    const file = `screens/${id}-${variant}.png`;
    await page.screenshot({ path: path.join(output, file), fullPage: true, animations: 'disabled' });
    item.images[variant] = file;
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  screens.push(item);
  persist();
  console.log(`${id} ${group} ${title}`);
}

async function scenario(title, action) {
  try { await action(); }
  catch (error) { failures.push({ title, message: error.message.slice(0, 400) }); persist(); console.log(`FAILED ${title}: ${error.message.slice(0, 100)}`); }
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' });
  const pageOptions = { viewport: { width: 1440, height: 1000 } };
  try {
    const publicPage = await browser.newPage(pageOptions);
    for (const [url, title] of [['/', '平台首頁'], ['/speaking/writing/login', 'Writing 登入'], ['/speaking/login', 'Speaking 登入'], ['/speaking/forgot-password', 'Speaking 忘記密碼'], ['/teacher/forgot-password', 'Writing 忘記密碼'], ['/teacher/reset-password', 'Writing 重設密碼'], ['/student/forgot-password', 'Writing 學生密碼申請']]) {
      await publicPage.goto(origin + url);
      await capture(publicPage, title, '首頁與登入');
    }
    await publicPage.close();

    for (const writing of [true, false]) {
      for (const role of ['admin', 'teacher']) {
        const context = await browser.newContext(pageOptions);
        const page = await context.newPage();
        const platform = writing ? 'Writing' : 'Speaking';
        const group = `${platform} ${role === 'admin' ? '管理員' : '老師'}`;
        await page.goto(origin + '/speaking/' + (writing ? 'writing/' : '') + 'login');
        await page.locator('input').first().fill(role);
        await page.locator('input[type=password]').fill(role + '123!');
        await page.locator('button[type=submit]').click();
        await page.waitForURL(writing ? '**/teacher/overview' : '**/speaking/teaching');
        await settle(page);
        const toggle = page.locator(writing ? '.header-hamburger' : 'button[aria-controls=mobile-nav]');
        await toggle.click();
        await page.waitForTimeout(300);
        const nav = page.locator(writing ? '.teacher-menu' : '#mobile-nav nav');
        const urls = await nav.locator('a').evaluateAll(elements => elements.map(element => ({ url: element.pathname + element.search, title: element.innerText })));
        await capture(page, '漢堡選單展開', group);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        for (const item of urls) {
          await page.goto(origin + item.url);
          await page.locator('h1').first().waitFor();
          await capture(page, item.title, group);
        }
        if (writing) {
          const routes = [
            ['/teacher/classes', '班級管理：新增班級', async () => page.getByRole('button', { name: '新增班級', exact: true }).click(), role === 'admin'],
            ['/teacher/exams', '考卷管理：新增考卷設定', async () => page.getByRole('button', { name: '新增考卷', exact: true }).click(), true],
          ];
          for (const [url, title, open, allowed] of routes) if (allowed) await scenario(title, async () => {
            await page.goto(origin + url); await settle(page); await open(); await capture(page, title, group);
            await page.keyboard.press('Escape');
          });
          await scenario('Writing 班級明細', async () => {
            await page.goto(origin + '/teacher/classes'); await settle(page);
            await page.locator('.class-card__title').first().click(); await capture(page, '班級明細：學生與老師', group);
          });
          await scenario('Writing 選班點數', async () => {
            if (role !== 'admin') return;
            await page.goto(origin + '/teacher/credits'); await settle(page);
            await page.locator('main select').selectOption({ index: 1 });
            await capture(page, '班級點數：選班後的加值表單', group, '僅檢視表單，未加值。');
          });
          await scenario('Writing 題目編輯', async () => {
            await page.goto(origin + '/teacher/questions'); await settle(page);
            const selects = page.locator('main select');
            if (await selects.count() > 1) await selects.nth(1).selectOption({ index: 1 });
            await capture(page, '題庫管理：選卷後的題目編輯', group);
          });
        } else {
          const refreshed = await context.request.post(origin + '/speaking/api/auth/refresh');
          const accessToken = (await refreshed.json()).accessToken;
          const classes = await context.request.get(origin + '/speaking/api/teaching/classes', { headers: { Authorization: 'Bearer ' + accessToken } });
          const rows = classes.ok() ? await classes.json() : [];
          const classId = rows.find(row => !row.deletedAt)?.id;
          if (classId) {
            for (const [section, tab, title] of [['classes', 'students', '班級學生與學習紀錄'], ['publications', 'publications', '班級發布測驗設定'], ['results', 'results', '班級成績與篩選'], ['students', 'students', '學生帳號：選班'], ['credits', '', '班級點數：選班']]) {
              await page.goto(origin + `/speaking/teaching?section=${section}&class=${classId}&classTab=${tab}`);
              await capture(page, title, group, '目前示範班級資料，未提交業務操作。');
            }
          }
          await scenario('Speaking 題庫編輯', async () => {
            await page.goto(origin + '/speaking/teaching?section=tasks'); await settle(page);
            const add = page.getByRole('button', { name: '新增題目', exact: true });
            if (await add.getAttribute('aria-disabled') === 'true' || await add.isDisabled()) {
              await capture(page, '題庫管理：尚無可編輯考卷', group, '目前示範老師尚無可編輯考卷，新增題目依網站權限停用。');
            } else {
              await add.click();
              await capture(page, '題庫管理：新增題目與 AI 設定', group);
            }
          });
        }
        await context.close();
      }
    }

    const studentContext = await browser.newContext(pageOptions);
    const studentPage = await studentContext.newPage();
    const login = await studentContext.request.post(origin + '/api/auth/sign-in', { data: { account: 'OW1001', password: process.env.E2E_STUDENT_PASSWORD } });
    if (!login.ok()) throw new Error('Writing demo student login failed');
    const session = await login.json();
    await studentContext.addInitScript(value => { localStorage.setItem('student', JSON.stringify(value.student)); localStorage.setItem('studentToken', value.accessToken); }, session);
    const examsResponse = await studentContext.request.get(origin + `/api/students/${session.student.id}/exams`, { headers: { Authorization: `Bearer ${session.accessToken}` } });
    const exams = examsResponse.ok() ? await examsResponse.json() : [];
    for (const [url, title] of [['/student/exams', '考卷與任務清單'], ['/student/preferences', 'AI 回饋語言'], ['/student/change-password', '修改密碼']]) {
      await studentPage.goto(origin + url); await capture(studentPage, title, 'Writing 學生');
    }
    for (const exam of Array.isArray(exams) ? exams : []) {
      const practice = exam.kind === 'practice';
      await studentPage.goto(origin + `/student/${practice ? 'practice' : 'exam'}/${exam.id}/intro`);
      await capture(studentPage, practice ? '寫作練習說明' : '考前說明與鍵盤檢查', 'Writing 學生');
      if (practice) {
        await studentPage.goto(origin + `/student/practice/${exam.id}`);
        await capture(studentPage, '寫作練習作答與建議', 'Writing 學生', '既有示範學生與考卷。未要求 AI 建議或批改。');
      }
    }
    await studentContext.close();

    const speakingContext = await browser.newContext(pageOptions);
    const speakingSession = JSON.parse(fs.readFileSync(path.join(root, '.secrets/local-review-student-session.json'), 'utf8'));
    await speakingContext.route('**/speaking/api/auth/refresh', route => route.fulfill({ json: speakingSession }));
    const speakingPage = await speakingContext.newPage();
    for (const [url, title] of [['/speaking/', '學生首頁'], ['/speaking/practice', '口說練習題庫'], ['/speaking/mock', '口說測驗清單'], ['/speaking/progress', '作答紀錄'], ['/speaking/materials', '教材資源'], ['/speaking/settings', '個人設定'], ['/speaking/account-security', '修改密碼']]) {
      await speakingPage.goto(origin + url); await capture(speakingPage, title, 'Speaking 學生');
    }
    const taskResponse = await speakingContext.request.get(origin + '/speaking/api/exams', { headers: { Authorization: `Bearer ${speakingSession.accessToken}` } });
    const banks = taskResponse.ok() ? await taskResponse.json() : [];
    const tasks = banks.flatMap(exam => exam.sections.flatMap(section => section.tasks));
    for (const task of tasks) {
      await speakingPage.goto(origin + '/speaking/practice/' + task.id);
      await capture(speakingPage, task.title, 'Speaking 學生題型', '既有示範學生與題庫，未開始錄音或提交批改。');
    }
    await speakingContext.close();
  } finally { await browser.close(); persist(); }
}

module.exports = { capture, settle, screens, failures, persist, output, origin };
if (require.main === module) main().catch(error => { failures.push({ title: 'capture', message: error.message }); persist(); console.error(error); process.exitCode = 1; });
