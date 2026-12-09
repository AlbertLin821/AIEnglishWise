const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('../client/node_modules/playwright');

const root = path.resolve(__dirname, '..');
const accounts = JSON.parse(fs.readFileSync(path.join(root, '.secrets/local-docker-accounts.json'), 'utf8'));
const origin = process.env.LOGIN_CHECK_ORIGIN || 'http://127.0.0.1:5196';

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [platform, roles] of Object.entries(accounts)) {
      for (const [role, credentials] of Object.entries(roles)) {
        const context = await browser.newContext();
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const route = platform === 'writing' ? '/speaking/writing/login' : '/speaking/login';
        await page.goto(origin + route);
        const account = page.locator('input[autocomplete="username"]');
        await account.fill(role === 'student' ? credentials.email || credentials.studentId : role);
        const password = page.locator('input[autocomplete="current-password"]');
        await password.fill('WrongPassword123!');
        await page.locator('button[type="submit"]').click();
        await page.getByRole('alert').waitFor();
        assert.equal(new URL(page.url()).pathname, route);
        await password.fill(credentials.password);
        await page.locator('button[type="submit"]').click();
        const destination = platform === 'writing'
          ? (role === 'student' ? '/student/exams' : '/teacher/overview')
          : (role === 'student' ? '/speaking/' : '/speaking/teaching');
        await page.waitForURL(url => url.pathname === destination);
        if (role === 'student' && platform === 'writing') {
          const token = await page.evaluate(() => localStorage.getItem('studentToken'));
          const denied = await context.request.get(origin + '/api/auth/student/reset-requests', {
            headers: { Authorization: `Bearer ${token}` },
          });
          assert.equal(denied.status(), 403, 'Students must not gain staff access');
        }
        assert.deepEqual(errors, [], `${platform}/${role}: runtime errors`);
        console.log(`PASS ${platform}/${role}: invalid password rejected; redirected to ${destination}`);
        await context.close();
      }
    }
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    for (const legacy of ['/student/login', '/teacher/login', '/writing/login', '/login']) {
      await page.goto(origin + legacy);
      await page.waitForURL('**/speaking/writing/login');
    }
    await page.locator('input[autocomplete="username"]').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    for (const [locale, label] of [['en', 'Account'], ['vi', 'Tài khoản'], ['zh-TW', '帳號']]) {
      await page.locator('select').selectOption(locale);
      await page.waitForFunction(text => document.querySelector('label[for="speaking-email"]')?.textContent.includes(text), label);
    }
    await page.locator('input[autocomplete="username"]').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('input[autocomplete="current-password"]').evaluate(input => input === document.activeElement), true);
    fs.mkdirSync(path.join(root, '_codex_artifacts'), { recursive: true });
    await page.screenshot({ path: path.join(root, '_codex_artifacts/unified-login-mobile.png'), fullPage: true });
    console.log('PASS legacy redirects and mobile overflow');
    await page.getByRole('link', { name: 'Speaking', exact: true }).click();
    await page.waitForURL('**/speaking/login');
    await page.getByRole('link', { name: 'Writing', exact: true }).click();
    await page.waitForURL('**/speaking/writing/login');
    await page.getByRole('link', { name: '忘記密碼?', exact: true }).click();
    await page.waitForURL('**/student/forgot-password');
    console.log('PASS language switching, keyboard order, platform tabs and password help');
    await context.close();
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
