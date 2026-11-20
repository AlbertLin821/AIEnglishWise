const { chromium } = require('../client/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const directory = path.resolve(__dirname, '../_codex_artifacts/teacher-review');
const source = path.join(directory, 'OutWise-AI-UI-離線審查.html');
const catalog = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../_codex_artifacts/ui-review/catalog.json'), 'utf8'));
const output = path.join(directory, 'verification');
fs.mkdirSync(output, { recursive: true });
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = []; const requests = [];
  const comment = '老師評語：標題請加大。\n</script><img src=x onerror=alert(1)>'; // Exercise embedded-note escaping.
  async function open(file) {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
    await page.goto(pathToFileURL(file).href);
    await page.locator('#all-screens').click();
    await page.locator('#screenshot').evaluate((img) => img.decode()).catch(async (error) => { console.log({ file, errors, src: (await page.locator('#screenshot').getAttribute('src'))?.slice(0, 60), message: await page.locator('#offline-message').innerText() }); throw error; });
    return { context, page };
  }
  try {
    const { page } = await open(source);
    assert.equal(await page.locator('#list button').count(), catalog.length);
    const imageCount = await page.evaluate(async () => {
      let count = 0;
      for (const screen of screens) for (const url of Object.values(screen.images)) {
        const image = new Image(); image.src = url; await image.decode(); if (!image.naturalWidth) throw new Error('Invalid image'); image.src = ''; count++;
      }
      return count;
    });
    assert.equal(imageCount, catalog.reduce((sum, screen) => sum + Object.keys(screen.images).length, 0));
    await page.locator('.return-info summary').click();
    await page.locator('#reviewer').fill('審查老師');
    await page.locator('#list button').filter({hasText:'01-speaking-login'}).click();
    await page.locator('#mobile').click(); await page.locator('#status').selectOption('changes'); await page.locator('#comment').fill(comment);
    await page.locator('#next').click(); await page.locator('#status').selectOption('approved'); await page.locator('#comment').fill('註冊畫面通過');
    const jsonDownload = page.waitForEvent('download'); await page.locator('#export').click();
    const jsonFile = path.join(output, 'teacher-feedback.json'); await (await jsonDownload).saveAs(jsonFile);
    const data = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    assert.equal(data.reviewer, '審查老師'); assert.equal(data.notes['01-speaking-login::mobile'].comment, comment);
    assert.equal(data.notes['02-speaking-register::mobile'].status, 'approved');
    const htmlDownload = page.waitForEvent('download'); await page.locator('#save-html').click();
    const returned = path.join(output, 'teacher-returned.html'); await (await htmlDownload).saveAs(returned);
    const received = await open(returned);
    assert.equal(await received.page.locator('#journey option').count(), require('./ui-review/journeys.cjs').journeys.length);
    assert.equal(await received.page.locator('#reviewer').inputValue(), '審查老師');
    await received.page.locator('#list button').filter({hasText:'01-speaking-login'}).click();
    await received.page.locator('#mobile').click();
    assert.equal(await received.page.locator('#comment').inputValue(), comment);
    assert.equal(await received.page.locator('#status').inputValue(), 'changes');
    await received.page.locator('#next').click(); assert.equal(await received.page.locator('#comment').inputValue(), '註冊畫面通過');
    const imported = await open(source);
    await imported.page.locator('#import-file').setInputFiles(jsonFile);
    await imported.page.locator('#list button').filter({hasText:'01-speaking-login'}).click();
    await imported.page.locator('#mobile').click(); assert.equal(await imported.page.locator('#comment').inputValue(), comment);
    assert((await imported.page.locator('#offline-message').innerText()).includes('已匯入 2 筆'));
    await imported.page.locator('#import-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"notes":{"01-speaking-login::desktop":{"status":"invalid","comment":"bad"}}}') });
    assert((await imported.page.locator('#offline-message').innerText()).includes('匯入失敗'));
    assert.equal(await imported.page.locator('#comment').inputValue(), comment);
    await imported.page.locator('#guided').click();
    await imported.page.locator('#journey').selectOption('speaking-teacher');
    assert.equal(await imported.page.locator('#list button').count(), 11);
    await imported.page.locator('#next').click();
    assert.equal(await imported.page.locator('#title').innerText(), catalog.find(screen => screen.id === '148-speaking-teacher-classes').title);
    await imported.page.locator('#all-screens').click();
    await imported.page.locator('#group').selectOption('口說十種題型'); assert.equal(await imported.page.locator('#list button').count(), 10);
    await imported.page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await imported.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(requests, []); assert.deepEqual(errors, []);
    const report = { passed: true, screens: catalog.length, imagesDecoded: imageCount, networkRequests: requests.length, checks: ['file:// opens without server or network', `${imageCount} embedded PNG images decode`, 'desktop/mobile notes are separate', 'JSON export and import', 'returned HTML restores feedback in a fresh browser context', 'embedded markup in comments remains text', 'invalid imports preserve existing feedback', 'category navigation and mobile overflow'] };
    fs.writeFileSync(path.join(directory, 'verification.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
  } finally { await browser.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
