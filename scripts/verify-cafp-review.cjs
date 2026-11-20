const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient } = require('../speaking/apps/api/node_modules/@prisma/client');
const dotenv = require('../server/node_modules/dotenv'), bcrypt = require('../speaking/apps/api/node_modules/bcryptjs');
const root = path.resolve(__dirname, '..'), base = 'http://127.0.0.1:5196';
const env = dotenv.parse(fs.readFileSync(path.join(root, 'speaking/.env'))), url = new URL(env.DATABASE_URL);
assert(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname === '/speakingwise');
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
const out = path.join(root, '_codex_artifacts/cafp'), review = require('./fresh-review-paths.cjs').output; fs.mkdirSync(out, { recursive: true });
const tag = `cafp-${Date.now()}`, screens = [], errors = [];
let browser, page, user, exam;
async function capture(id, title) {
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group: 'CAFP 四維評分', brandVersion: 'outwise-sections-v1', url: page.url(), note: '固定 CAFP 驗收資料，用於表格、語言、空白及 HTML 安全呈現測試，不是實際 AI 評分或效度驗證。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) { await page.setViewportSize(viewport); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(review, file), fullPage: true }); screen.images[variant] = file; }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function main() {
  const { parseCafp } = await import('../speaking/packages/ai/dist/index.js');
  const transcript = 'I enjoy the library because it is quiet.';
  const raw = { overall_evaluation: '能清楚說明地點與原因。', dimension_scores: ['complexity', 'accuracy', 'fluency', 'pragmaticsCohesion'].map((dimension, index) => ({ dimension, score: [2, 2, 2, 3][index], comment: '此處以簡單句連結原因。', evidence: 'I enjoy the library' })), revision_feedback: [{ category: 'deep', dimension: 'complexity', original: 'I enjoy the library', revised: '<img src=x onerror="window.cafpInjected=1">', explanation: '這是驗收用的 HTML 文字，必須顯示為純文字。' }], revision_exception: '作答只有一句，僅提供一項修改示範。' };
  const result = parseCafp(raw, { transcript, taskType: 'IELTS_PART_2', prompt: 'Describe a place.', locale: 'zh-TW' }, 'fixture', 'ui-fixture', 'speaking-cafp-v2');
  user = await db.user.create({ data: { email: `${tag}@example.com`, name: 'CAFP 驗收學生', role: 'STUDENT', passwordHash: await bcrypt.hash('CafpReview123!', 4) } });
  exam = await db.exam.create({ data: { name: 'CAFP 介面驗收', type: 'IELTS', tasks: { create: { title: 'CAFP 地點描述', taskType: 'IELTS_PART_2', prompt: 'Describe a place.', content: { card: { title: 'Describe a place.', bullets: [] } }, timing: { answerSec: 60 }, order: 1 } } }, include: { tasks: true } });
  const attempt = await db.attempt.create({ data: { userId: user.id, taskId: exam.tasks[0].id, mode: 'PRACTICE', status: 'SCORED', recordings: { create: { objectKey: 'ui-cafp-fixture', mimeType: 'audio/webm', durationMs: 30000, sizeBytes: 100, status: 'TRANSCRIBED', transcript: { create: { text: transcript, language: 'en', segments: [], words: [], provider: 'fixture' } } } }, score: { create: { overall: result.overall, dimensions: result.dimensions, details: { provider: 'fixture', cafp: result.cafp }, model: 'ui-fixture', promptVersion: 'speaking-cafp-v2' } } } });
  const invalid = await db.attempt.create({ data: { userId: user.id, taskId: exam.tasks[0].id, mode: 'PRACTICE', status: 'FAILED', recordings: { create: { objectKey: 'ui-invalid-fixture', mimeType: 'audio/webm', durationMs: 30000, sizeBytes: 100, status: 'FAILED', error: 'NO_VALID_ANSWER' } } } });
  browser = await chromium.launch({ channel: 'chrome', headless: true }); page = await browser.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/speaking/login`); await page.locator('#speaking-email').fill(user.email); await page.locator('#speaking-password').fill('CafpReview123!'); await page.locator('form button[type=submit]').click(); await page.waitForURL('**/speaking/');
  await page.goto(`${base}/speaking/progress/${attempt.id}`);
  for (const [locale, id, title] of [['zh-TW', '159-cafp-result-zh', 'CAFP 結果：分數表與評語分區'], ['en', '160-cafp-result-en', 'CAFP results: English interface'], ['vi', '161-cafp-result-vi', 'CAFP: giao diện tiếng Việt']]) {
    await page.getByRole('button', { name: 'ZH / EN / VI', exact: true }).click(); await page.getByRole('menuitemradio', { name: { 'zh-TW': '繁體中文', en: 'English', vi: 'Tiếng Việt' }[locale], exact: true }).click(); await expect(page.getByText('2.5 / 5', { exact: true })).toBeVisible(); await expect(page.getByRole('table')).toBeVisible(); await expect(page.getByText(raw.revision_feedback[0].revised, { exact: true })).toBeVisible();
    assert.equal(await page.locator('img[src="x"]').count(), 0); assert.equal(await page.evaluate(() => window.cafpInjected), undefined); await expect(page.getByText(transcript, { exact: true })).toBeVisible(); await capture(id, title);
  }
  await page.getByRole('button', { name: 'ZH / EN / VI', exact: true }).click(); await page.getByRole('menuitemradio', { name: '繁體中文', exact: true }).click(); await page.goto(`${base}/speaking/progress/${invalid.id}`); await expect(page.getByRole('status').filter({ hasText: '無有效作答，不提供分數。錄音次數仍依規則計算。' })).toBeVisible(); assert.equal(await page.getByRole('button', { name: '重試', exact: true }).count(), 0); assert.equal(await page.getByRole('table').count(), 0); await capture('162-cafp-no-valid-answer', '無有效作答：不造分數、不重試 AI');
  await db.score.update({ where: { attemptId: attempt.id }, data: { overall: 77, dimensions: { pronunciation: 70, fluency: 80, grammar: 75, vocabulary: 80, taskResponse: 80 }, details: { provider: 'fixture' }, promptVersion: 'speaking-score-v1' } });
  await page.goto(`${base}/speaking/progress/${attempt.id}`); await expect(page.getByText('77 / 100', { exact: true })).toBeVisible(); await expect(page.getByRole('table')).toHaveText(/發音/); await capture('163-cafp-legacy-score', '歷史成績保留原有百分量尺');
  assert.deepEqual(errors, []);
  const file = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(file)), ids = new Set(screens.map(item => item.id)); manifest.screens = [...manifest.screens.filter(item => !ids.has(item.id)), ...screens]; manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  const report = { passed: true, states: screens.length, screenshots: screens.length * 2, checks: ['CAFP equal-weight midpoint rounds upward to 2.5/5', 'Semantic score table and separate comments in three interface languages', 'Untrusted revision HTML renders as text', 'UI locale changes preserve English response and original feedback language', 'No valid answer shows no fabricated score or AI retry', 'Historical 77/100 remains on original scale'], limitation: 'Seeded UI fixtures, not external AI evaluation or teacher calibration' }; fs.writeFileSync(path.join(out, 'browser.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
}
main().catch(async error => { console.error(error); await page?.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => { await browser?.close(); await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(db, [exam?.id].filter(Boolean)); if (user) await db.attempt.deleteMany({ where: { userId: user.id } }); if (exam) await db.exam.deleteMany({ where: { id: exam.id } }); if (user) await db.user.delete({ where: { id: user.id } }); await db.$disconnect(); });
