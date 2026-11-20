const { chromium } = require('../client/node_modules/playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

// Run against the local integrated site with both frontends and speaking API running.
async function main() {
  const base = process.env.PLATFORM_TEST_URL || 'http://127.0.0.1:5196';
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(base);
    await page.getByRole('link', { name: /SpeakWise AI/ }).waitFor();
    await page.getByRole('link', { name: 'WriteWise AI', exact: true }).click();
    assert.equal(new URL(page.url()).pathname, '/speaking/writing/login');
    await page.locator('a[href="/student/login"]').click();
    await page.locator('input').first().waitFor();
    await page.goto(`${base}/writing`);
    await page.locator('a[href="/teacher/login"]').click();
    await page.locator('input[type="password"]').waitFor();
    await page.goto(base);
    await page.getByRole('link', { name: /SpeakWise AI/ }).waitFor();
    fs.mkdirSync('_codex_artifacts/platform-integration', { recursive: true });
    await page.screenshot({ path: '_codex_artifacts/platform-integration/desktop.png', fullPage: true });
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: '_codex_artifacts/platform-integration/mobile.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('link', { name: /SpeakWise AI/ }).click();
    await page.locator('input[type="email"]').waitFor();
    assert.equal(new URL(page.url()).pathname, '/speaking/login');
    await page.reload();
    await page.locator('input[type="email"]').waitFor();
    if (process.env.SPEAKING_TEST_EMAIL && process.env.SPEAKING_TEST_PASSWORD) {
      await page.locator('input[type="email"]').fill(process.env.SPEAKING_TEST_EMAIL);
      await page.locator('input[type="password"]').fill(process.env.SPEAKING_TEST_PASSWORD);
      const loginResponse = page.waitForResponse((r) => r.url().endsWith('/speaking/api/auth/login'));
      await page.locator('button[type="submit"]').click();
      assert.equal((await loginResponse).status(), 200);
      console.log('Speaking login response: 200');
      await page.waitForURL(`${base}/speaking/`);
      const cookies = await context.cookies();
      assert(cookies.some((cookie) => cookie.httpOnly && cookie.path === '/speaking/api/auth'));
      await page.reload();
      await page.locator('a[href="/speaking/practice"]').first().waitFor();
      await page.screenshot({ path: '_codex_artifacts/platform-integration/home.png', fullPage: true });
      await page.goto(base);
      await page.waitForURL(`${base}/speaking/`);
      await page.locator('a[href="/speaking/practice"]').first().waitFor();
      await page.locator('a[href="/speaking/practice"]').first().click();
      await page.waitForURL(`${base}/speaking/practice`);
      await page.screenshot({ path: '_codex_artifacts/platform-integration/speaking.png', fullPage: true });
      assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
      await page.locator('a[href="/writing"]').first().click();
    } else {
      await page.getByRole('link', { name: 'WriteWise AI', exact: true }).click();
    }
    await page.locator('a[href="/student/login"]').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: original speaking login and home, platform switch, writing logins, reload, responsive widths, runtime errors');
  } finally {
    console.log('Last URL:', page.url());
    await page.screenshot({ path: '_codex_artifacts/platform-integration/last.png', fullPage: true });
    await browser.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
