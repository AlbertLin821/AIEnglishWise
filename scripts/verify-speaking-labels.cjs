// node scripts/verify-speaking-labels.cjs runs a local Vite instance with isolated browser sessions.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../speaking/apps/web');
const fromWeb = createRequire(path.join(root, 'package.json'));
const { chromium, expect } = require('../client/node_modules/@playwright/test');

const samples = [
  ['TOEIC', 'TOEIC Speaking', 'READ_ALOUD', '多益口說 朗讀', 'Read a Text Aloud'],
  ['TOEFL', 'TOEFL iBT Speaking', 'LISTEN_AND_REPEAT', '新托福口說 聽後複誦', 'Listen and Repeat'],
  ['IELTS', 'IELTS Speaking', 'IELTS_PART_3', '雅思口說 深入討論', 'Part 3 · Discussion'],
];
const room = { id: 'room', name: 'Class A', members: [] };
const banks = samples.map(([type, name, taskType, title, sectionTitle], i) => ({
  id: 'bank-' + i, type, name, classId: room.id, scopeClass: room, schoolName: 'Campus', folderName: 'Spring',
  sections: [{
    id: 'section-' + i, order: 1, title: sectionTitle, taskTypes: [taskType], taskCount: 1,
    tasks: [{ id: 'item-' + i, examId: 'bank-' + i, taskType, title, prompt: 'Discuss learning.', hints: [], content: {}, timing: { answerSec: 60 } }],
  }],
}));
const brand = /TOEIC|TOEFL|IELTS|多益|托福|雅思/i;

async function checkLabels(page) {
  const text = await page.locator('body').innerText();
  const options = await page.locator('select option').allTextContents();
  const matches = [...text.split('\n'), ...options].filter((label) => brand.test(label));
  assert.deepEqual(matches, [], page.url() + ' includes ' + matches.join(', '));
}

async function checkWidth(field) {
  await expect(field).toBeVisible();
  await expect.poll(() => field.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1;
  })).toBe(true);
}

async function verify(page, origin) {
  const exams = [...banks];
  const tasks = banks.flatMap((exam) => exam.sections[0].tasks);
  const errors = [];
  let role = 'TEACHER', createdExam, createdTask, savedTask;
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(15_000);
  await page.routeWebSocket('**/*', (ws) => ws.close());
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/speaking/api/')) return route.continue();
    const endpoint = url.pathname.slice('/speaking/api'.length);
    const reply = (json) => route.fulfill({ json });
    switch (endpoint) {
      case '/auth/refresh':
        return reply({ accessToken: 'test', user: { id: 'test', role, name: 'Sample', locale: 'zh-TW' } });
      case '/teaching/classes':
        return reply([room]);
      case '/teaching/exams':
        if (request.method() === 'GET') return reply(exams);
        createdExam = request.postDataJSON();
        exams.push({ id: 'created', ...createdExam, type: 'TOEIC', scopeClass: room });
        return reply(exams.at(-1));
      case '/teaching/tasks':
        if (request.method() === 'GET') return reply(tasks);
        createdTask = request.postDataJSON();
        tasks.push({ ...createdTask, id: 'new-task' });
        return reply(tasks.at(-1));
      case '/teaching/tasks/item-0':
        savedTask = request.postDataJSON();
        return reply(savedTask);
      case '/exams':
        return reply(banks);
      case '/exams/materials':
        return reply(banks.flatMap((exam) => exam.sections[0].tasks.map(item => ({ ...item, exam: exam.type }))));
      case '/sessions/available':
        return reply(banks.map(bank => ({ ...bank, examId: bank.id, className: room.name, maxRuns: 2, usedRuns: 1 })));
      case '/sessions':
        return reply(banks.map(bank => ({ id: bank.id, name: bank.name, status: 'SUBMITTED', createdAt: '2026-12-01T00:00:00Z' })));
      case '/attempts':
        return reply({
          total: 3, take: 20, skip: 0,
          items: banks.map(bank => ({
            id: bank.id, task: bank.sections[0].tasks[0], mode: 'PRACTICE', status: 'FAILED',
            startedAt: '2026-12-01T00:00:00Z', recordings: [], score: null,
          })),
        });
      case '/attempts/statistics':
        return reply({ total: 0, available: { cafp: 0, legacy: 0 } });
      case '/adaptive':
        return reply({ rooms: [], plans: [] });
      default:
        return route.fulfill({ status: 404, json: {} });
    }
  });

  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto(origin + '/speaking/teaching?section=exams');
  await expect(page.locator('[id^="exam-row-"]')).toHaveCount(3, { timeout: 15_000 });
  await checkLabels(page);

  await page.setViewportSize({ width: 390, height: 844 });
  const create = button('新增考卷');
  await checkWidth(create);
  await create.press('Enter');
  const form = page.locator('form').filter({ has: button('儲存並新增題目') });
  const roomSelect = form.locator('select');
  await expect(roomSelect).toHaveCount(1);
  await checkWidth(roomSelect);
  await checkLabels(page);
  const name = form.locator('input').first();
  await name.fill('Spring conversation');
  await name.press('Tab');
  await expect(roomSelect).toBeFocused();
  await roomSelect.press('ArrowDown');
  await expect(roomSelect).toHaveValue(room.id);
  await button('儲存並新增題目').press('Enter');
  const type = page.locator('select[aria-describedby="task-type-drafts"]');
  await checkWidth(type);
  assert.equal(createdExam.name, 'Spring conversation');
  assert.equal(createdExam.classId, room.id);
  assert.ok(!Object.hasOwn(createdExam, 'type'));
  await expect(type).toHaveValue('READ_ALOUD');
  await expect(type.locator('option:checked')).toContainText('朗讀短文');
  assert.deepEqual(await type.locator('option').evaluateAll((ops) => ops.map((o) => o.value)), [
    'READ_ALOUD', 'DESCRIBE_PICTURE', 'RESPOND_QUESTIONS', 'RESPOND_USING_INFORMATION',
    'EXPRESS_OPINION', 'LISTEN_AND_REPEAT', 'TAKE_INTERVIEW', 'IELTS_PART_3',
  ]);
  await checkLabels(page);
  const seconds = page.getByLabel('作答秒數');
  await expect(seconds).toHaveValue('45');
  await type.press('End');
  await expect(type).toHaveValue('IELTS_PART_3');
  await expect(seconds).toHaveValue('180');
  await page.locator('#question-name').fill('School discussion');
  await page.getByLabel('英文題目').fill('Should students choose their own courses?');
  await button('儲存題目').press('Enter');
  await expect.poll(() => createdTask?.taskType).toBe('IELTS_PART_3');
  assert.equal(createdTask.examId, 'created');
  assert.equal(createdTask.timing.answerSec, 180);
  await expect(page.getByText('已儲存', { exact: true })).toBeVisible();
  await checkLabels(page);

  await page.goto(origin + '/speaking/teaching?section=tasks');
  await expect(page.getByText('School discussion', { exact: true })).toBeVisible();
  await checkLabels(page);
  const oldRow = page.locator('.staff-list li').filter({ hasText: '朗讀短文' });
  await oldRow.getByRole('button', { name: '編輯', exact: true }).click();
  await expect(page.locator('#question-name')).toHaveValue('朗讀短文');
  await expect(seconds).toHaveValue('60');
  await button('儲存題目').press('Enter');
  await expect.poll(() => savedTask?.title).toBe(samples[0][3]);
  assert.equal(savedTask.taskType, 'READ_ALOUD');
  assert.equal(savedTask.timing.answerSec, 60);

  role = 'STUDENT';
  const links = page.locator('a[href^="/speaking/practice/item-"]');
  for (const [locale, read] of [['zh-TW', '朗讀短文'], ['en', 'Read a Text Aloud'], ['vi', 'Đọc thành tiếng']]) {
    await page.evaluate((value) => localStorage.setItem('sw.locale', value), locale);
    await page.goto(origin + '/speaking/practice');
    await expect(links).toHaveCount(3);
    await checkLabels(page);
    await expect(links.first()).toContainText(read);
    assert.equal((await links.first().innerText()).split(read).length, 2);
    const filter = page.locator('select').filter({ has: page.locator('option[value="READ_ALOUD"]') });
    await checkWidth(filter);
    await filter.press('End');
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute('href', '/speaking/practice/item-2');
    await page.goto(origin + '/speaking/materials');
    await expect(links).toHaveCount(3);
    await expect(page.getByText(read, { exact: true })).toBeVisible();
    await checkLabels(page);
    await page.goto(origin + '/speaking/progress');
    const history = page.locator('a[href^="/speaking/progress/bank-"]');
    await expect(history).toHaveCount(3);
    await expect(history.first()).toContainText(read);
    await checkLabels(page);
    await page.goto(origin + '/speaking/mock');
    await expect(page.getByText(room.name, { exact: true })).toHaveCount(3);
    await expect(page.locator('li').filter({ has: page.locator('button') })).toHaveCount(3);
    await checkLabels(page);
  }
  assert.deepEqual(errors, []);
}

async function main() {
  const { createServer } = await import(pathToFileURL(fromWeb.resolve('vite')));
  const server = await createServer({
    root, envDir: false,
    define: { 'import.meta.env.VITE_API_BASE_URL': '"/speaking/api"' },
    server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null },
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ serviceWorkers: 'block' });
    await verify(page, new URL(server.resolvedUrls.local[0]).origin);
    console.log('Speaking assessment creation, keyboard, timing, legacy editing, multilingual practice, materials and histories passed.');
  } finally {
    await browser?.close();
    await server.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
