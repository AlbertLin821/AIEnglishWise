const { chromium } = require('../client/node_modules/playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fixture = JSON.parse(fs.readFileSync('_codex_artifacts/ui-review/speaking-completion-checks.json')).fixture;
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
  try {
    for (const route of ['/teacher/login', '/student/login', '/speaking/login']) {
      await page.goto('http://127.0.0.1:5192' + route);
      await page.locator('input').first().waitFor();
      for (const width of [320, 390, 768, 1280, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route}: ${width}`);
      }
      if (route === '/teacher/login') {
        assert(await page.locator('.student-lang-btn').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 12));
        await page.locator('.header-nav a').first().hover();
        assert.notEqual(await page.locator('.header-nav a').first().evaluate(el => getComputedStyle(el).color), 'rgb(156, 225, 240)');
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('input[type=email]').fill(fixture.adminEmail); await page.locator('input[type=password]').fill(fixture.password);
    await page.getByRole('button', { name: '登入', exact: true }).click(); await page.waitForURL('**/speaking/');
    await page.goto('http://127.0.0.1:5192/speaking/teaching');
    await page.getByRole('button', { name: '題庫編輯', exact: true }).click();
    assert.equal(new URL(page.url()).searchParams.get('section'), 'tasks');
    await page.getByRole('heading', { name: '題庫編輯', exact: true }).waitFor();
    assert.equal(await page.getByRole('heading', { name: '帳號角色', exact: true }).isVisible(), false);
    await page.reload(); await page.getByRole('heading', { name: '題庫編輯', exact: true }).waitFor();
    await page.getByRole('button', { name: '班級', exact: true }).click();
    await page.getByRole('button', { name: '學生與學習紀錄', exact: true }).first().click();
    const classId = new URL(page.url()).searchParams.get('class'); assert(classId);
    await page.reload(); await page.getByRole('button', { name: '下載班級成績 CSV' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('class'), classId);
    await page.getByRole('textbox', { name: /名稱/ }).filter({ visible: true }).first().fill('Invalid member test');
    await page.getByRole('textbox', { name: '學生 Email，每行一位' }).fill('not-registered-polish@example.test');
    await page.getByRole('button', { name: '儲存', exact: true }).filter({ visible: true }).first().click();
    await page.getByRole('alert').filter({ hasText: 'Student accounts not found' }).waitFor();
    await page.goto('http://127.0.0.1:5192/speaking/progress?skip=20&reviewPage=1'); await page.reload();
    assert.equal(new URL(page.url()).searchParams.get('skip'), '20');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert(await page.evaluate(() => { const node = document.createElement('div'); node.className = 'animate-pulse'; document.body.append(node); const disabled = getComputedStyle(node).animationName === 'none'; node.remove(); return disabled; }));
    assert.deepEqual(errors, []);
    fs.writeFileSync('_codex_artifacts/ui-review/hallmark-polish-checks.json', JSON.stringify({ passed: true, checks: ['3 login routes at 5 widths', 'functional text at least 12px', 'readable navigation hover', 'management work sections and reload', 'selected class retained across reload', 'inline error on rejected class save', 'history URL state', 'reduced-motion animation disabled', 'no pageerror'] }, null, 2));
    console.log('PASS Hallmark polish browser checks');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
