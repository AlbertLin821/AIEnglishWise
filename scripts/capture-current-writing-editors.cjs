const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../client/node_modules/playwright');
const capture = require('./capture-current-teacher-review.cjs');

async function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(capture.output, 'catalog.json'), 'utf8'));
  capture.screens.push(...manifest.screens);
  capture.failures.push(...manifest.failures);
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(capture.origin + '/speaking/writing/login');
    await page.locator('input').first().fill('teacher');
    await page.locator('input[type=password]').fill('teacher123!');
    await page.locator('button[type=submit]').click();
    await page.waitForURL('**/teacher/overview');
    await page.goto(capture.origin + '/teacher/questions');
    await capture.settle(page);
    await page.locator('main select').nth(1).selectOption({ index: 1 });
    await page.getByRole('button', { name: '+ 新增單題', exact: true }).click();
    const options = await page.locator('#new-question-type option').evaluateAll(elements => elements.map(element => ({ value: element.value, title: element.textContent })));
    for (const option of options) {
      await page.locator('#new-question-type').selectOption(option.value);
      await capture.capture(page, option.title + '：新增題目表單', 'Writing 老師', '顯示尚未儲存的題型表單，未新增題目或變更考卷。');
    }
    const speaking = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await speaking.goto(capture.origin + '/speaking/login');
    await speaking.locator('input').first().fill('teacher');
    await speaking.locator('input[type=password]').fill('teacher123!');
    await speaking.locator('button[type=submit]').click();
    await speaking.waitForURL('**/speaking/teaching');
    await speaking.goto(capture.origin + '/speaking/teaching?section=tasks');
    await capture.capture(speaking, '題庫管理：尚無可編輯考卷', 'Speaking 老師', '示範老師尚無自己的可編輯考卷，新增題目依網站權限停用。');
    capture.failures.splice(0, capture.failures.length, ...capture.failures.filter(failure => failure.title !== 'Speaking 題庫編輯'));
  } finally { await browser.close(); capture.persist(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
