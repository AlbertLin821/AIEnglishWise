const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require('../client/node_modules/playwright');
const origin = process.env.OUTWISE_ORIGIN || 'https://tape-rod-sas-albert.trycloudflare.com';
const phase = process.env.QA_PHASE || 'after';
const demo = JSON.parse(fs.readFileSync('.secrets/hpserver-deploy.json', 'utf8'));
const output = path.resolve('_codex_artifacts/qa-20261120', phase);
fs.mkdirSync(output, { recursive: true });
const report = { origin, phase, startedAt: new Date().toISOString(), checks: [], failures: [], pageErrors: [] };
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  async function page() { const c = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); const p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => report.pageErrors.push(e.message)); return p; }
  async function shot(p, id) { await p.screenshot({ path: path.join(output, id + '.png'), fullPage: true }); }
  async function check(name, action) { try { await action(); report.checks.push(name); console.log('PASS ' + name); } catch (e) { report.failures.push({ name, error: e.message.slice(0, 600) }); console.log('FAIL ' + name); } }
  async function staff(platform, role) {
    const p = await page(), a = demo[platform][role]; await p.goto(origin + (platform === 'writing' ? '/teacher/login' : '/speaking/login'));
    await p.locator('input[type=email]').fill(a.email); await p.locator('input[type=password]').fill(a.password); await p.locator('button[type=submit]').click();
    await p.waitForURL(platform === 'writing' ? '**/teacher/overview' : /\/speaking\/(?:teaching)?$/); return p;
  }
  try {
    const home = await page(); await home.goto(origin); await home.getByRole('heading', { level: 1 }).waitFor(); await shot(home, 'home-desktop');
    await check('D-02 direct hero destinations', async () => { assert.equal(await home.locator('.ow-hero a[href="/speaking/"]').count(), 1); assert.equal(await home.locator('.ow-hero a[href="/writing"]').count(), 1); });
    const wt = await staff('writing', 'teacher'); await wt.getByRole('heading', { name: /儀表板|Dashboard/ }).waitFor({timeout:5000}).catch(() => {}); await shot(wt, 'writing-dashboard');
    await check('W-02 hidden sidebar cannot receive focus', async () => { assert.equal(await wt.locator('.teacher-sidebar').getAttribute('aria-hidden'), 'true'); await wt.getByRole('button', { name: '功能選單' }).click(); await wt.locator('.teacher-sidebar__close').waitFor(); assert(await wt.locator('.teacher-sidebar__close').evaluate(el => el === document.activeElement)); await wt.keyboard.press('Escape'); assert.equal(await wt.locator('.header-hamburger').evaluate(el => el === document.activeElement), true); });
    await check('D-01 account security is a separate route', async () => { assert.equal(await wt.locator('input[type=password]').count(), 0); await wt.goto(origin + '/teacher/security'); await wt.getByRole('heading', { name: '帳號安全', exact: true }).waitFor(); assert.equal(await wt.locator('input[type=password]').count(), 3); await shot(wt, 'writing-security'); });
    await wt.goto(origin + '/teacher/classes'); await wt.locator('.card').first().waitFor(); await shot(wt, 'writing-classes');
    const st = await staff('speaking', 'teacher'); await st.goto(origin + '/speaking/teaching'); await st.getByRole('heading', { name: '口說教學管理', exact: true }).waitFor();
    await st.getByRole('button', { name: '學生與學習紀錄', exact: true }).first().click();
    await shot(st, 'speaking-teacher-class');
    await check('S-03 class sections are distinct', async () => { for (const label of ['學生', '發布測驗', '成績']) await st.getByRole('button', { name: label, exact: true }).waitFor(); await st.getByRole('button', { name: '成績', exact: true }).click(); await st.getByRole('button', { name: '匯出篩選結果 CSV', exact: true }).waitFor(); assert.equal(await st.getByRole('button', { name: '永久刪除學生帳號', exact: true }).count(), 0); await shot(st, 'speaking-class-results'); });
    const ss = await page(); await ss.goto(origin + '/speaking/login'); await ss.locator('input[type=email]').fill(demo.speaking.student.email); await ss.locator('input[type=password]').fill(demo.speaking.student.password); await ss.locator('button[type=submit]').click(); await ss.waitForURL('**/speaking/'); await ss.goto(origin + '/speaking/practice'); await ss.getByRole('heading', { name: '口說練習', exact: true }).waitFor(); await ss.locator('a[href*="/practice/"]').first().click(); await ss.getByRole('group', { name: '作答模式', exact: true }).waitFor(); await shot(ss, 'speaking-task-desktop');
    await check('S-02 one visible recording mode', async () => { const modes = ss.getByRole('group', { name: '作答模式', exact: true }); await modes.waitFor(); assert.equal(await modes.getByRole('button').count(), 2); assert.equal(await modes.getByRole('button', { pressed: true }).count(), 1); assert.equal(await ss.getByRole('button', { name: '錄音', exact: true }).count(), 1); });
    for (const [p, id] of [[home, 'home'], [wt, 'writing-classes'], [ss, 'speaking-task'], [st, 'speaking-class']]) {
      await p.setViewportSize({ width: 390, height: 844 }); await shot(p, id + '-mobile');
      await check(id + ' 390px no horizontal overflow', async () => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)));
    }
  } finally { await browser.close(); report.finishedAt = new Date().toISOString(); fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2)); }
  if (report.failures.length) process.exitCode = 1;
}
main().catch(e => { report.failures.push({ name: 'harness', error: e.message }); fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2)); console.error(e.message); process.exitCode = 1; });
