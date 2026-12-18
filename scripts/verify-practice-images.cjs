// Run with node scripts/verify-practice-images.cjs. Only the local Vite server receives network traffic.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../client');
const fromClient = createRequire(path.join(root, 'package.json'));
const { chromium, expect } = fromClient('@playwright/test');

const draft = {
  content: 'Write a sentence about a dog playing with a ball.',
  word1: 'dog',
  word2: 'ball',
  writingPoints: 'Use both words.',
  hints: ['Find the animal.', 'Describe its action.', 'Check the verb.'],
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const examUrl = '/api/questions/exam/17';
const imageUrl = '/api/uploads/questions/sample.jpg';

async function verify(page, origin) {
  const drafts = [], uploads = [], saved = [], errors = [];
  let failUpload = false;
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.clear();
    if (location.pathname.startsWith('/student/')) {
      localStorage.setItem('studentToken', 'mock-student-session');
      localStorage.setItem('student', JSON.stringify({ id: 9, name: 'Student' }));
    } else {
      localStorage.setItem('token', 'mock-teacher-session');
      localStorage.setItem('teacher', JSON.stringify({ role: 'teacher', name: 'Teacher' }));
    }
  });
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    const endpoint = url.pathname;
    if (!endpoint.startsWith('/api/')) return route.continue();
    if (endpoint === '/api/exams') {
      return route.fulfill({ json: [{ id: 17, kind: 'practice', title: 'Practice', canManage: true }] });
    }
    if (endpoint === '/api/exams/17/practice/start') {
      return route.fulfill({ json: { session: { id: 1 }, questions: [{ ...saved[0], id: 1 }] } });
    }
    if (endpoint === '/api/writing/sessions/1/questions/1/ai-revisions') {
      return route.fulfill({ json: { history: [], used: 0, limit: 1 } });
    }
    if (endpoint === examUrl) {
      if (request.method() === 'GET') return route.fulfill({ json: [] });
      saved.push(request.postDataJSON());
      return route.fulfill({ json: { id: saved.length } });
    }
    if (endpoint === examUrl + '/generate') {
      drafts.push(request.postDataJSON());
      return route.fulfill({ json: { draft, model: 'mock', promptVersion: 'v1' } });
    }
    if (endpoint === '/api/questions/image') {
      uploads.push(request.postDataJSON());
      if (failUpload) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: { imageUrl } });
    }
    if (endpoint === imageUrl) {
      const body = Buffer.from(uploads[0].data.split(',')[1], 'base64');
      return route.fulfill({ contentType: 'image/jpeg', body });
    }
    return route.fulfill({ status: 404, json: {} });
  });

  const button = (name) => page.getByRole('button', { name, exact: true });
  const attach = page.locator('[name="practice-attach-image"]');
  const editor = page.locator('.ProseMirror').first();
  const image = page.locator('.question-image-editor img');
  const generate = button('生成題目');
  const submit = page.locator('form:has(#new-question-type) button[type=submit]');
  async function openQuestion(level) {
    await page.goto(origin + '/teacher/questions?examId=17&add=1');
    await page.locator('#new-question-type').selectOption('essay');
    await expect(submit).toHaveText('加入題庫');
    await expect(submit).toBeEnabled();
    await button('AI 協助生成').click();
    await page.locator('[name="practice-level"]').selectOption(level);
    const chooser = page.waitForEvent('filechooser');
    await button('選擇圖片或 PDF').click();
    const before = await page.evaluate(() => scrollY);
    await (await chooser).setFiles({ name: 'sample.png', mimeType: 'image/png', buffer: png });
    await expect(attach).toBeChecked();
    // Measure before Playwright's click can scroll a covered button into view.
    const position = await generate.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const footer = button.form.querySelector('.staff-editor-actions').getBoundingClientRect();
      return {
        footerPosition: getComputedStyle(button.form.querySelector('.staff-editor-actions')).position,
        space: Math.min(innerHeight, footer.top) - rect.bottom,
        hit: button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.bottom - 1)),
        after: scrollY,
      };
    });
    const info = JSON.stringify({ before, position });
    assert.equal(position.footerPosition, 'static', 'Editor actions must follow the form fields');
    assert.ok(position.hit && position.space >= 8, 'Leave 8px above the viewport edge ' + info);
    if (position.after !== before) assert.ok(position.space < 9, 'Only scroll far enough to clear the footer ' + info);
  }

  await openQuestion('A2');
  await generate.click();
  await expect(editor).toHaveText(draft.content);
  const placeholder = page.locator('.rich-editor__surface:has(.ProseMirror)').first().locator('.rich-editor__placeholder');
  await expect(editor).toBeInViewport();
  await expect(placeholder).toHaveCount(0);
  await expect(image).toHaveAttribute('src', origin + imageUrl);
  await expect(image).toHaveJSProperty('naturalWidth', 1);
  assert.equal(drafts[0].type, 'essay');
  assert.equal(drafts[0].level, 'A2');
  assert.equal(drafts[0].keywords, undefined);
  assert.equal(drafts[0].attachImage, true);
  assert.equal(drafts[0].images.length, 1);
  assert.match(drafts[0].images[0], /^data:image\/jpeg;base64,\/9j\//);
  assert.equal(uploads[0].data, drafts[0].images[0]);
  assert.equal(uploads[0].examId, 17);
  await button('預覽學生畫面').click();
  const preview = page.locator('.question-student-preview-modal img');
  await expect(preview).toHaveAttribute('src', origin + imageUrl);
  await expect(preview).toHaveJSProperty('naturalWidth', 1);
  await button('關閉').click();
  await submit.click();
  await expect.poll(() => saved.length).toBe(1);
  assert.equal(saved[0].imageUrl, imageUrl);
  assert.equal(saved[0].content, draft.content);
  assert.equal(saved[0].word1, draft.word1);
  assert.equal(saved[0].word2, draft.word2);

  await page.goto(origin + '/student/practice/17');
  const studentImage = page.locator('.practice-room .exam-question-visual img');
  await expect(studentImage).toHaveAttribute('src', origin + imageUrl);
  await expect(studentImage).toHaveJSProperty('naturalWidth', 1);

  await page.setViewportSize({ width: 390, height: 844 });
  await openQuestion('C1');
  await attach.uncheck();
  await generate.click();
  await expect(editor).toHaveText(draft.content);
  await expect(placeholder).toHaveCount(0);
  await expect(image).toHaveCount(0);
  await submit.click();
  await expect.poll(() => saved.length).toBe(2);
  assert.equal(drafts[1].level, 'C1');
  assert.equal(drafts[1].images[0], drafts[0].images[0]);
  assert.ok(!drafts[1].attachImage);
  assert.equal(uploads.length, 1);
  assert.equal(saved[1].imageUrl, null);
  assert.equal(saved[1].content, draft.content);

  await openQuestion('A2');
  failUpload = true;
  await generate.click();
  await expect(page.locator('.practice-question-generator [role="alert"]')).toBeVisible();
  await expect(editor).toHaveText(draft.content);
  await expect(page.getByPlaceholder(/^word1/)).toHaveValue(draft.word1);
  await expect(image).toHaveCount(0);
  assert.equal(uploads.length, 2);

  const edited = 'Describe the dog near the old oak tree.';
  await editor.fill(edited);
  await generate.click();
  await button('保留草稿').click();
  await expect(editor).toHaveText(edited);
  assert.equal(drafts.length, 3);

  // Hold the new attachment until after cancelling the replacement.
  const uploadPath = '**/api/questions/image';
  let pending;
  await page.route(uploadPath, (route) => { pending = route; }, { times: 1 });
  await generate.click();
  await button('取代草稿').click();
  await expect.poll(() => Boolean(pending)).toBe(true);
  const aborted = page.waitForEvent('requestfailed', request => request.url().endsWith('/api/questions/image'));
  await button('取消生成').click();
  await aborted;
  await pending.fulfill({ json: { imageUrl } });
  await expect(generate).toBeEnabled();
  await expect(editor).toHaveText(edited);
  await expect(image).toHaveCount(0);
  await expect(page.locator('.practice-question-generator [role="alert"]')).toHaveCount(0);
  const alert = page.locator('.practice-question-generator [role="alert"]');
  for (const [code, text, status] of [
    ['DRAFT_OUTPUT_TRUNCATED', 'AI 已達單次輸出上限', 503],
    ['DRAFT_QUOTA_EXCEEDED', 'AI 服務額度不足', 503],
    ['DRAFT_LEVEL_MISMATCH', '未通過所選 CEFR 程度的檢查', 503],
    ['DRAFT_IMAGE_UNAVAILABLE', '無法辨識圖片內容', 503],
    ['DRAFT_TIMEOUT', '回應逾時', 503],
    ['DRAFT_BUSY', '忙碌中', 429],
    ['DRAFT_RATE_LIMIT', '每分鐘最多生成六次', 429],
  ]) {
    await page.route('**/api/questions/exam/17/generate', route =>
      route.fulfill({ status, json: { code, message: 'private diagnostics' } }), { times: 1 });
    await generate.click();
    await button('取代草稿').click();
    await expect(alert).toContainText(text);
    await expect(alert).not.toContainText('private');
    await expect(editor).toHaveText(edited);
    await expect(attach).toBeChecked();
    await expect(generate).toBeEnabled();
  }
  assert.deepEqual(errors, []);
}

async function main() {
  const { createServer } = await import(pathToFileURL(fromClient.resolve('vite')));
  const server = await createServer({
    root,
    envFile: false,
    define: { 'import.meta.env.VITE_API_URL': '""' },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
    await verify(page, new URL(server.resolvedUrls.local[0]).origin);
    console.log('Practice images: upload, preview, save, student room, reference-only, upload failure, cancellation and seven error states passed.');
  } finally {
    await browser?.close();
    await server.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
