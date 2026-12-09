const fs = require('node:fs');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium } = require('../client/node_modules/playwright');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const accounts = JSON.parse(fs.readFileSync(path.join(root, '.secrets/local-docker-accounts.json'))).speaking;
const origin = process.env.LOGIN_CHECK_ORIGIN || 'http://127.0.0.1:5196';

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const [role, credentials] of Object.entries(accounts)) {
      const context = await browser.newContext();
      const login = await context.request.post(origin + '/speaking/api/auth/login', { data: credentials });
      assert.equal(login.status(), 200);
      const session = await login.json();
      const headers = { Authorization: `Bearer ${session.accessToken}` };
      const page = await context.newPage();
      await page.goto(origin + '/speaking/');
      await page.waitForURL(url => url.pathname === (role === 'student' ? '/speaking/' : '/speaking/teaching'));
      if (role !== 'student') {
        for (const route of ['mock', 'practice', 'progress']) {
          await page.goto(origin + '/speaking/' + route);
          await page.waitForURL('**/speaking/teaching');
        }
        assert.equal(await page.locator('header a[href="/speaking/mock"]').count(), 0);
        for (const mode of ['EXAM', 'PRACTICE']) {
          const response = await context.request.post(origin + '/speaking/api/recording-runs', {
            headers, data: { id: randomUUID(), taskId: randomUUID(), questionIndex: 0, mode },
          });
          assert.equal(response.status(), 403);
        }
        const response = await context.request.post(origin + '/speaking/api/sessions', { headers, data: { examId: randomUUID() } });
        assert.equal(response.status(), 403);
        await page.goto(origin + '/speaking/teaching?section=tasks');
        const type = page.getByLabel(/測驗類型/).first();
        await type.selectOption('IELTS');
        assert.equal(await type.inputValue(), 'IELTS');
        await type.selectOption('TOEFL');
        assert.equal(await type.inputValue(), 'TOEFL');
        await page.getByRole('button', { name: '新增考卷', exact: true }).waitFor();
        const addQuestion = page.getByRole('button', { name: '新增題目', exact: true });
        const banks = await context.request.get(origin + '/speaking/api/teaching/exams', { headers });
        assert.ok(banks.ok());
        if ((await banks.json()).length) {
          await addQuestion.click();
          await page.getByRole('textbox', { name: '英文題目', exact: true }).first().waitFor();
        } else {
          assert.equal(role, 'teacher', 'An administrator should have seeded shared banks');
        }
        if (role === 'admin') {
          fs.mkdirSync(path.join(root, '_codex_artifacts'), { recursive: true });
          await page.screenshot({ path: path.join(root, '_codex_artifacts/speaking-exam-editor.png'), fullPage: true });
        }
      } else {
        await page.goto(origin + '/speaking/teaching');
        await page.waitForURL(url => url.pathname === '/speaking/');
        const denied = await context.request.get(origin + '/speaking/api/teaching/exams', { headers });
        assert.equal(denied.status(), 403);
        const allowed = await context.request.get(origin + '/speaking/api/exams', { headers });
        assert.equal(allowed.status(), 200);
      }
      console.log(`PASS ${role}: role routes, navigation and API permissions`);
      await context.close();
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
