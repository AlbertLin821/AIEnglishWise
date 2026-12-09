const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../client/node_modules/playwright');
const output = path.resolve(__dirname, '../_codex_artifacts/teacher-review-current/verification');
fs.mkdirSync(output, { recursive: true });
const source = path.resolve(__dirname, '../_codex_artifacts/teacher-review/OutWise-AI-老師審查-2026-12-09.html');

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  const requests = [];
  async function open(file) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
    await page.goto(pathToFileURL(file).href);
    await page.locator('#all-screens').click();
    return { context, page };
  }
  try {
    const { context, page } = await open(source);
    const count = await page.locator('#list button').count();
    const decoded = await page.evaluate(async () => {
      let count = 0;
      for (const screen of screens) for (const src of Object.values(screen.images)) {
        const image = new Image(); image.src = src; await image.decode();
        if (!image.naturalWidth) throw new Error('Invalid image');
        image.src = ''; count++;
      }
      return count;
    });
    assert.equal(decoded, count * 2);
    const panel = await page.locator('.review-panel').boundingBox();
    const main = await page.locator('#main').boundingBox();
    assert(panel.x < main.x && panel.x + panel.width <= main.x + 1);
    await page.locator('#list button').nth(2).click();
    const comment = '字體請加大。<img src=x onerror=alert(1)>\n第二行測試';
    await page.locator('#mobile').click();
    await page.locator('#status').selectOption('changes');
    await page.locator('#comment').fill(comment);
    await page.locator('#desktop').click();
    assert.equal(await page.locator('#comment').inputValue(), '');
    await page.locator('#status').selectOption('approved');
    const htmlDownload = page.waitForEvent('download');
    await page.locator('#save-html').click();
    const saved = path.join(output, 'returned-review.html');
    await (await htmlDownload).saveAs(saved);
    const restored = await open(saved);
    await restored.page.locator('#list button').nth(2).click();
    assert.equal(await restored.page.locator('#status').inputValue(), 'approved');
    await restored.page.locator('#mobile').click();
    assert.equal(await restored.page.locator('#comment').inputValue(), comment);
    assert.equal(await restored.page.locator('#status').inputValue(), 'changes');
    const jsonDownload = restored.page.waitForEvent('download');
    await restored.page.locator('#export').click();
    const json = path.join(output, 'feedback.json');
    await (await jsonDownload).saveAs(json);
    const imported = await open(source);
    await imported.page.locator('#import-file').setInputFiles(json);
    await imported.page.locator('#list button').nth(2).click();
    await imported.page.locator('#mobile').click();
    assert.equal(await imported.page.locator('#comment').inputValue(), comment);
    await page.screenshot({ path: path.join(output, 'review-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    await context.close();
    const report = { passed: true, screens: count, images: decoded, errors, networkRequests: requests.length, checks: ['file:// offline use', 'all embedded images decode', 'feedback panel is on the left', 'desktop and mobile notes remain separate', 'returned HTML restores approvals and comments in a fresh context', 'JSON export/import', 'comments containing HTML remain plain text', 'mobile viewport has no page overflow'] };
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
