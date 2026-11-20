const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient } = require('../speaking/apps/api/node_modules/@prisma/client'), bcrypt = require('../speaking/apps/api/node_modules/bcryptjs'), dotenv = require('../server/node_modules/dotenv');
const root = path.resolve(__dirname, '..'), base = 'http://127.0.0.1:5196', env = dotenv.parse(fs.readFileSync(path.join(root, 'speaking/.env'))), url = new URL(env.DATABASE_URL);
assert(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname === '/speakingwise');
assert(!env.NKUST_API_KEY && !env.OPENAI_API_KEY && !env.GEMINI_API_KEY, 'This test uses an explicitly unconfigured AI environment and labelled transcript fixtures');
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } }), review = require('./fresh-review-paths.cjs').output, out = path.join(root, '_codex_artifacts/recording-history'); fs.mkdirSync(out, { recursive: true });
let browser, page, user, exam; const checks = [], screens = [], errors = [];
async function capture(id, title) {
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group: '錄音自動歷程與獨立評分', brandVersion: 'outwise-sections-v1', url: page.url(), note: 'Chrome 產生的測試音訊；逐字稿為明示的固定驗收資料。AI 未設定時驗收不造逐字稿或分數，不代表實際 AI 評分。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) { await page.setViewportSize(viewport); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(review, file), fullPage: true }); screen.images[variant] = file; }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function main() {
  const tag = `recording-history-${Date.now()}`;
  user = await db.user.create({ data: { email: `${tag}@example.com`, name: '錄音歷程驗收學生', passwordHash: await bcrypt.hash('History123!', 4) } });
  exam = await db.exam.create({ data: { name: '錄音歷程驗收', type: 'TOEIC', tasks: { create: { title: '自動保存驗收題', taskType: 'READ_ALOUD', order: 1, prompt: 'Read the sentence aloud.', content: { text: 'I enjoy the library.' }, timing: { prepareSec: 0, answerSec: 30 } } } }, include: { tasks: true } });
  browser = await chromium.launch({ channel: 'chrome', headless: true }); page = await browser.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => { const context = new AudioContext(), oscillator = context.createOscillator(), gain = context.createGain(), output = context.createMediaStreamDestination(); gain.gain.value = 0.08; oscillator.connect(gain).connect(output); oscillator.start(); await context.resume(); return output.stream; } }); });
  await page.goto(base + '/speaking/login'); await page.locator('#speaking-email').fill(user.email); await page.locator('#speaking-password').fill('History123!'); await page.locator('form button[type=submit]').click(); await page.waitForURL('**/speaking/');
  await page.goto(`${base}/speaking/practice/${exam.tasks[0].id}`); await page.getByRole('button', { name: '錄音', exact: true }).first().click(); await page.waitForTimeout(1800); await page.getByRole('button', { name: '停止錄音', exact: true }).first().click();
  await expect(page.getByText('伺服器已收件，重送會沿用同一筆錄音。', { exact: true })).toBeVisible();
  const recording = await db.recording.findFirstOrThrow({ where: { attempt: { userId: user.id } }, include: { attempt: true } });
  assert.equal(recording.scoreRequestedAt, null); assert.equal(await db.score.count({ where: { attemptId: recording.attemptId } }), 0); assert.equal(await db.recording.count({ where: { attempt: { userId: user.id } } }), 1); await capture('177-recording-auto-saved', '停止後自動保存音檔，不必先索取 AI 評分');
  await expect.poll(async () => (await db.recording.findUniqueOrThrow({ where: { id: recording.id } })).error).toBe('AI_UNAVAILABLE'); assert.equal(await db.transcript.count({ where: { recordingId: recording.id } }), 0);
  checks.push('Stopping automatically saves one real audio file and does not request a score; unconfigured AI never invents student speech');
  const transcript = 'I enjoy the library. This is a labelled UI test transcript.';
  await db.transcript.create({ data: { recordingId: recording.id, text: transcript, language: 'en', segments: [], words: [], provider: 'ui-fixture' } }); await db.recording.update({ where: { id: recording.id }, data: { status: 'TRANSCRIBED', error: null } }); await db.attempt.update({ where: { id: recording.attemptId }, data: { status: 'SUBMITTED' } });
  await page.goto(`${base}/speaking/progress/${recording.attemptId}`); await expect(page.getByText(transcript, { exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: '索取 AI 評分', exact: true })).toBeVisible(); await page.getByRole('button', { name: '回放', exact: true }).click(); await expect.poll(() => page.locator('audio').evaluate(audio => audio.readyState)).toBeGreaterThan(0); await capture('178-transcript-without-score', '歷程保留逐字稿與私人音檔，尚未索取分數');
  await page.getByRole('button', { name: '索取 AI 評分', exact: true }).click(); await expect.poll(async () => Boolean((await db.recording.findUniqueOrThrow({ where: { id: recording.id } })).scoreRequestedAt)).toBe(true);
  await expect.poll(async () => (await db.recording.findUniqueOrThrow({ where: { id: recording.id } })).error).toBe('AI_UNAVAILABLE'); await page.reload(); await expect(page.getByText('AI 服務尚未可用。錄音已保存，管理員完成設定後可重試，不重扣錄音次數。', { exact: true }).first()).toBeVisible(); await capture('179-score-service-unavailable', '索取評分與錄音次數分開，AI 未設定時明確回報');
  assert.equal(await db.recordingRun.count({ where: { userId: user.id, startedAt: { not: null } } }), 1); assert.equal(await db.score.count({ where: { attemptId: recording.attemptId } }), 0);
  checks.push('History playback uses the private recording endpoint; an explicit score request does not create another recording take');
  await page.goto(`${base}/speaking/practice/${exam.tasks[0].id}`); await expect(page.getByText('伺服器已收件，重送會沿用同一筆錄音。', { exact: true })).toBeVisible(); await expect(page.locator('audio').last()).toBeVisible(); await page.getByText('錄音保存方式', { exact: true }).click(); await capture('180-recording-storage-policy', '伺服器音檔還原及本機 100 MB 待同步保存說明');
  const capacity = await page.evaluate(async () => {
    const store = await import('/speaking/src/features/speaking/draftStore.ts');
    const first = await store.saveDraft('capacity-test-large', new Blob([new Uint8Array(store.MAX_PENDING_AUDIO_BYTES)]));
    const blocked = await store.saveDraft('capacity-test-extra', new Blob(['x']));
    const retained = (await store.loadDraft('capacity-test-large'))?.size;
    const replacement = await store.saveDraft('capacity-test-large', new Blob(['small']));
    const released = await store.saveDraft('capacity-test-extra', new Blob(['x']));
    await store.clearDraft('capacity-test-large'); await store.clearDraft('capacity-test-extra');
    return { first, blocked, retained, replacement, released };
  });
  assert.deepEqual(capacity, { first: true, blocked: false, retained: 100 * 1024 * 1024, replacement: true, released: true });
  checks.push('IndexedDB enforces a total 100 MB limit without deleting an unsynced draft; replacing a draft releases capacity');
  assert.deepEqual(errors, []); const file = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(file)), ids = new Set(screens.map(screen => screen.id)); manifest.screens = [...manifest.screens.filter(screen => !ids.has(screen.id)), ...screens]; manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  const report = { passed: true, checks, states: screens.length, screenshots: screens.length * 2, ai: 'No live provider keys; one explicitly seeded transcript for UI verification' }; fs.writeFileSync(path.join(out, 'browser.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
}
main().catch(async error => { console.error(error); await page?.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => { await browser?.close(); await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(db, [exam?.id].filter(Boolean)); if (user) { await db.attempt.deleteMany({ where: { userId: user.id } }); await db.recordingRun.deleteMany({ where: { userId: user.id } }); } if (exam) await db.exam.deleteMany({ where: { id: exam.id } }); if (user) await db.user.delete({ where: { id: user.id } }); await db.$disconnect(); });
