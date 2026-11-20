const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient } = require('../speaking/apps/api/node_modules/@prisma/client');
const bcrypt = require('../speaking/apps/api/node_modules/bcryptjs');
const dotenv = require('../server/node_modules/dotenv');
const environment = dotenv.parse(fs.readFileSync(path.resolve(__dirname, '../speaking/.env'), 'utf8'));
const url = new URL(environment.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname !== '/speakingwise') throw new Error('Only local development database allowed');
const db = new PrismaClient({ datasources: { db: { url: environment.DATABASE_URL } } });
const root = require('./fresh-review-paths.cjs').output;
const out = path.resolve(__dirname, '../_codex_artifacts/recording-runs');
const base = 'http://127.0.0.1:5196';
let browser, user, exam, session, page;
const screens = [], errors = [];
async function capture(id, title) {
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, brandVersion: 'outwise-sections-v1', group: '口說錄音與討論計時', url: page.url(), note: '臨時測驗場次、自產靜音音訊；驗收後移除。不是正式考卷或 AI 評分。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
    await page.setViewportSize(viewport); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(root, file), fullPage: true }); screen.images[variant] = file;
  }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function main() {
  const tag = `exam-recording-${Date.now()}`;
  user = await db.user.create({ data: { email: `${tag}@example.com`, name: '錄音測驗驗收學生', passwordHash: await bcrypt.hash('Recording123!', 4) } });
  exam = await db.exam.create({ data: { name: '錄音計次測驗驗收', type: 'IELTS' } });
  const task = await db.task.create({ data: { examId: exam.id, taskType: 'IELTS_PART_3', order: 0, title: '測驗討論題', prompt: 'Talk about learning.', content: { question: 'How do you learn?', followUp: 'Why is practice useful?' }, timing: { answerSec: 180 } } });
  const unit = { index: 0, prompt: 'How do you learn?', answerSec: 180, studentBudgetSec: 180, prepareSec: 0, readSec: 0, listenSec: 0, bufferSec: 0 };
  session = await db.examSession.create({ data: { userId: user.id, examId: exam.id, mode: 'EXAM', status: 'IN_PROGRESS', startedAt: new Date(), endsAt: new Date(Date.now() + 900000), items: { create: { taskId: task.id, order: 0, state: { task: { title: task.title, prompt: task.prompt, taskType: task.taskType, content: task.content }, units: [unit], unitIndex: 0, startedAt: Date.now(), done: false, skipped: [] } } } } });
  browser = await chromium.launch({ channel: 'chrome', headless: true }); page = await browser.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__tracks = []; window.__audioContexts = [];
    navigator.mediaDevices.getUserMedia = async () => { const context = new AudioContext(); const destination = context.createMediaStreamDestination(); const oscillator = context.createOscillator(); const gain = context.createGain(); gain.gain.value = 0; oscillator.connect(gain); gain.connect(destination); oscillator.start(); await context.resume(); window.__audioContexts.push(context); window.__tracks.push(...destination.stream.getTracks()); return destination.stream; };
  });
  await page.goto(`${base}/speaking/login`); await page.locator('header select').selectOption('zh-TW');
  await page.locator('#speaking-email').fill(user.email); await page.locator('#speaking-password').fill('Recording123!'); await page.locator('form button[type=submit]').click(); await page.waitForURL('**/speaking/');
  await page.goto(`${base}/speaking/mock?session=${session.id}`);
  await expect(page.getByText('錄音已用 0 / 1 次，剩餘 1 次', { exact: true })).toBeVisible();
  await capture('141-speaking-exam-recording-ready', '測驗錄音：每題 1 次');
  await page.getByRole('button', { name: '錄音', exact: true }).click();
  await expect(page.getByRole('button', { name: '停止錄音', exact: true })).toBeVisible();
  await page.evaluate(() => { const track = window.__tracks.at(-1); track.stop(); track.dispatchEvent(new Event('ended')); });
  await expect(page.getByText('裝置中斷已登記，本次不扣次。', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '錄音', exact: true }).click();
  await expect(page.getByText('錄音已用 1 / 1 次，剩餘 0 次', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '取得開場題', exact: true }).click();
  await expect(page.getByRole('button', { name: '播放考官', exact: true })).toBeVisible();
  const active = await db.recordingRun.findFirstOrThrow({ where: { userId: user.id, status: 'RECORDING' } });
  const before = active.studentMs; await page.waitForTimeout(2000);
  assert.equal((await db.recordingRun.findUniqueOrThrow({ where: { id: active.id } })).studentMs, before);
  await capture('142-speaking-exam-discussion-waiting', '測驗討論：等待不扣學生時間');
  await page.getByRole('button', { name: '播放考官', exact: true }).click();
  await expect(page.getByRole('button', { name: '開始這回合作答', exact: true })).toBeEnabled({ timeout: 30000 });
  await page.getByRole('button', { name: '開始這回合作答', exact: true }).click(); await page.waitForTimeout(1300);
  await page.getByRole('button', { name: '停止錄音', exact: true }).click();
  await expect(page.getByText('空白錄音已扣 1 次，保留音檔但不送 AI 評分。', { exact: true })).toBeVisible();
  await expect(page.getByText('伺服器已收件，重送會沿用同一筆錄音。', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '下一頁', exact: true })).toBeEnabled();
  await capture('143-speaking-exam-recording-submitted', '測驗空白錄音：扣次並收件、不送 AI');
  assert.equal(await db.attempt.count({ where: { sessionId: session.id } }), 1);
  await page.getByRole('button', { name: '下一頁', exact: true }).click();
  const submit = page.getByRole('button', { name: '確認交卷', exact: true });
  await expect(submit).toBeVisible(); await submit.click();
  await expect.poll(async () => (await db.examSession.findUniqueOrThrow({ where: { id: session.id } })).status).toBe('SUBMITTED');
  await expect(page.getByRole('link', { name: '空白錄音已扣 1 次，保留音檔但不送 AI 評分。', exact: true })).toBeVisible();
  await capture('144-speaking-exam-recording-result', '測驗結果：明示空白原因，不虛構分數');
  assert.deepEqual(errors, []);
  const file = path.join(root, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(file, 'utf8')), ids = new Set(screens.map(s => s.id));
  manifest.screens = [...manifest.screens.filter(s => !ids.has(s.id)), ...screens]; manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  const result = { passed: true, checks: ['Exam uses one take; device interruption refunds; retake reuses one exam answer', 'Waiting pauses student timer', 'Blank take is received without AI; advancing and final submission work', 'Desktop/mobile have no horizontal overflow or pageerror'], states: screens.length, screenshots: screens.length * 2 };
  fs.writeFileSync(path.join(out, 'exam-browser.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2));
}
main().catch(async error => { console.error(error); await page?.screenshot({ path: path.join(out, 'exam-failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => {
  await browser?.close(); await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(db, [exam?.id].filter(Boolean)); if (user) { await db.attempt.deleteMany({ where: { userId: user.id } }); await db.recordingRun.deleteMany({ where: { userId: user.id } }); await db.examSession.deleteMany({ where: { userId: user.id } }); }
  if (exam) await db.exam.deleteMany({ where: { id: exam.id } }); if (user) await db.user.delete({ where: { id: user.id } }); await db.$disconnect();
});
