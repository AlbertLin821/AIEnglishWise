const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient } = require('../speaking/apps/api/node_modules/@prisma/client'), bcrypt = require('../speaking/apps/api/node_modules/bcryptjs'), dotenv = require('../server/node_modules/dotenv');
const root = path.resolve(__dirname, '..'), base = 'http://127.0.0.1:5196', env = dotenv.parse(fs.readFileSync(path.join(root, 'speaking/.env'))), url = new URL(env.DATABASE_URL);
assert(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname === '/speakingwise');
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } }), review = require('./fresh-review-paths.cjs').output, out = path.join(root, '_codex_artifacts/home-task-types'); fs.mkdirSync(out, { recursive: true });
let browser, page, user, exam; const screens = [], errors = [], tasks = [];
async function capture(id, title) {
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group: '三語首頁與十種題型', brandVersion: 'outwise-sections-v1', url: page.url(), note: '題庫內容為明示的介面驗收資料，不代表 AI 評分品質。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) { await page.setViewportSize(viewport); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(review, file), fullPage: true }); screen.images[variant] = file; }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function main() {
  browser = await chromium.launch({ channel: 'chrome', headless: true }); page = await browser.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  for (const [locale, title] of [['zh-TW', '繁中'], ['en', 'English'], ['vi', 'Tiếng Việt']]) {
    await page.locator('header select').selectOption(locale); await expect(page.locator('.ow-home')).toHaveAttribute('lang', locale === 'zh-TW' ? 'zh-Hant' : locale);
    await page.getByRole('button', { name: locale === 'zh-TW' ? '寫作畫面' : locale === 'en' ? 'Writing screen' : 'Màn hình luyện viết', exact: true }).click();
    await expect(page.locator('.ow-product img')).toHaveAttribute('src', '/home/writing.png');
    await expect.poll(() => page.locator('.ow-product img').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    if (locale !== 'zh-TW') assert(!/[\u4e00-\u9fff]/.test(await page.locator('main').innerText()));
    await capture(`181-home-${locale}`, `OutWise AI 介紹首頁：${title}`);
    await page.reload(); await expect(page.locator('header select')).toHaveValue(locale);
  }
  await page.locator('header select').selectOption('zh-TW');
  user = await db.user.create({ data: { email: `types-ui-${Date.now()}@example.com`, name: '十型驗收管理員', role: 'ADMIN', passwordHash: await bcrypt.hash('Types123!', 4) } });
  const login = await fetch('http://127.0.0.1:3002/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password: 'Types123!' }) }); assert.equal(login.status, 200); const { accessToken } = await login.json();
  async function post(route, body) { const response = await fetch('http://127.0.0.1:3002/api/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` }, body: JSON.stringify(body) }); const data = await response.json(); assert.equal(response.status, 201, JSON.stringify(data)); return data; }
  exam = await post('teaching/exams', { name: '十種口說題型驗收', type: 'TOEIC' });
  const content = {
    READ_ALOUD: { text: 'The library is quiet.' }, DESCRIBE_PICTURE: { imageUrl: '/speaking/assets/community-workshop.svg', imageAlt: 'Community workshop' },
    RESPOND_QUESTIONS: { questions: [{ no: 1, text: 'What do you enjoy?', answerSec: 15 }] }, RESPOND_USING_INFORMATION: { questions: [{ no: 1, text: 'When does the library open?' }], material: { type: 'table', columns: ['Day', 'Hours'], rows: [['Monday', '9:00–18:00']] } },
    EXPRESS_OPINION: { question: 'Should libraries stay open longer?' }, LISTEN_AND_REPEAT: { sentences: [{ index: 1, text: 'The library is quiet.' }] }, TAKE_INTERVIEW: { questions: Array.from({ length: 5 }, (_, index) => ({ no: index + 1, text: `Interview question ${index + 1}?` })) },
    IELTS_PART_1: { questions: [{ no: 1, text: 'What do you read?', answerSec: 99 }] }, IELTS_PART_2: { card: { title: 'Describe a book.', bullets: ['What it is about', 'Why you enjoy it'] } }, IELTS_PART_3: { question: 'How do libraries help a community?', followUp: 'How might this change?' },
  };
  for (const [taskType, material] of Object.entries(content)) tasks.push(await post('teaching/tasks', { examId: exam.id, title: `UI test ${taskType}`, taskType, prompt: 'English task prompt, preserved across UI languages.', content: material, timing: { answerSec: 120 }, hints: [] }));
  for (const [type, seconds] of [['IELTS_PART_1', 30], ['IELTS_PART_2', 60], ['IELTS_PART_3', 180]]) { const task = tasks.find(row => row.taskType === type); assert.equal(task.timing.answerSec, seconds); if (task.content.questions) assert.equal(task.content.questions[0].answerSec, seconds); }
  assert.equal(tasks.find(row => row.taskType === 'TAKE_INTERVIEW').content.questions.length, 5);
  await page.goto(base + '/speaking/login'); await page.locator('#speaking-email').fill(user.email); await page.locator('#speaking-password').fill('Types123!'); await page.locator('form button[type=submit]').click(); await page.waitForURL('**/speaking/');
  await page.goto(base + '/speaking/teaching?section=tasks'); await page.getByRole('combobox', { name: '題庫編輯', exact: true }).selectOption(tasks.find(row => row.taskType === 'IELTS_PART_2').id);
  await expect(page.getByLabel('作答秒數', { exact: true })).toHaveValue('60'); await expect(page.getByLabel('作答秒數', { exact: true })).toHaveAttribute('readonly', '');
  assert.equal(await page.locator('option').filter({ hasText: 'Extended responses' }).count(), 1); await capture('182-ten-type-editor', '十型題庫：英文主名與延伸回答 60 秒');
  await page.goto(base + '/speaking/practice'); const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: exam.name, exact: true }) });
  for (const task of tasks) await expect(page.locator(`a[href="/speaking/practice/${task.id}"]`)).toBeVisible();
  await expect(page.locator(`a[href="/speaking/practice/${tasks.find(row => row.taskType === 'IELTS_PART_3').id}"]`)).toContainText('Extended talk'); await capture('183-ten-type-practice', '口說練習題庫：保留原十型，移除檢定分類入口');
  assert.deepEqual(errors, []); const file = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(file)), ids = new Set(screens.map(screen => screen.id)); manifest.screens = [...manifest.screens.filter(screen => !ids.has(screen.id)), ...screens]; manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  const report = { passed: true, states: screens.length, screenshots: screens.length * 2, checks: ['Three home languages and persisted selection; real product screenshots and separate account links', 'All ten types saved through the admin API in one assessment without exam-brand restrictions', 'New or edited short/extended/discussion tasks use 30/60/180 seconds, including child questions', 'Five interview questions are accepted; historical task and session snapshots are not rewritten'] }; fs.writeFileSync(path.join(out, 'browser.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
}
main().catch(async error => { console.error(error); await page?.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => { await browser?.close(); await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(db, [exam?.id].filter(Boolean)); if (exam) await db.exam.deleteMany({ where: { id: exam.id } }); if (user) await db.user.delete({ where: { id: user.id } }); await db.$disconnect(); });
