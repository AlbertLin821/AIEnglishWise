const { chromium } = require('../client/node_modules/playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto('http://127.0.0.1:5198/');
    await page.locator('#all-screens').click();
    await page.locator('#screenshot').evaluate((img) => img.decode());
    assert((await page.locator('#list button').count()) >= 91);
    await page.locator('#list button').filter({ hasText: '01-speaking-login' }).click();
    await page.locator('.more-tools summary').click();
    await page.locator('#compare').click();
    assert((await page.locator('#screenshot').getAttribute('src')).startsWith('before/'));
    await page.locator('#compare').click();
    await page.locator('#mobile').click();
    assert.equal(await page.locator('#mobile').getAttribute('aria-pressed'), 'true');
    await page.locator('#status').selectOption('changes');
    await page.locator('#comment').fill('UI review test note');
    await page.reload();
    await page.locator('#mobile').click();
    assert.equal(await page.locator('#comment').inputValue(), 'UI review test note');
    await page.locator('#next').click();
    assert((await page.locator('#title').innerText()).includes('註冊'));
    await page.locator('#group').selectOption('口說十種題型');
    assert.equal(await page.locator('#list button').count(), 10);
    await page.locator('#search').fill('no-matching-screen');
    assert.equal(await page.locator('#list button').count(), 0);
    await page.locator('#search').fill('');
    const download = page.waitForEvent('download');
    await page.locator('#export').click();
    assert((await download).suggestedFilename().endsWith('.json'));
    await page.locator('#group').selectOption('');
    await page.locator('#desktop').click();
    await page.locator('#screenshot').evaluate((img) => img.decode());
    await page.screenshot({ path: path.resolve(__dirname, '../_codex_artifacts/ui-review/gallery-desktop.png'), fullPage: false });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.resolve(__dirname, '../_codex_artifacts/ui-review/gallery-mobile.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log('PASS: gallery catalog, viewport toggle, notes persistence, navigation, search/filter, JSON download, mobile layout, no pageerror');
  } finally { await browser.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
