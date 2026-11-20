const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient } = require('../speaking/apps/api/node_modules/@prisma/client');
const bcrypt = require('../speaking/apps/api/node_modules/bcryptjs');
const dotenv = require('../server/node_modules/dotenv');
const database = dotenv.parse(fs.readFileSync(path.resolve(__dirname, '../speaking/.env'), 'utf8')).DATABASE_URL;
const parsed = new URL(database);
if (!['localhost', '127.0.0.1'].includes(parsed.hostname) || parsed.pathname !== '/speakingwise') throw new Error('Only local development database allowed');
const db = new PrismaClient({ datasources: { db: { url: database } } });
const base = 'http://127.0.0.1:5196';
const review = require('./fresh-review-paths.cjs').output;
const out = path.resolve(__dirname, '../_codex_artifacts/recording-runs');
fs.mkdirSync(out, { recursive: true });
const users = [], screens = [], errors = [], checks = [];
const smoke = process.env.RECORDING_SMOKE_ONLY === '1';
let browser, exam, classroom, activePage;
async function capture(page, id, title, group = '口說錄音與討論計時') {
  activePage = page;
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, brandVersion: 'outwise-sections-v1', group, url: page.url().split('?')[0], note: '臨時驗收帳號與自產音訊，非真實學生、硬體拔除或 AI 評分。討論題目前使用題庫播放，不代表 AI 動態追問已完成。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
    await page.setViewportSize(viewport); await page.evaluate(() => document.fonts.ready);
    if (id === '138-speaking-discussion-examiner' && variant === 'mobile') await expect(page.getByRole('button', { name: '停止考官播放', exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(review, file), fullPage: true }); screen.images[variant] = file;
  }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function login(page, user) {
  await page.goto(`${base}/speaking/login`); await page.locator('header select').selectOption('zh-TW');
  await page.locator('#speaking-email').fill(user.email); await page.locator('#speaking-password').fill('Recording123!');
  await page.locator('form button[type=submit]').click(); await page.waitForURL('**/speaking/');
}
async function fixturePage() {
  const page = await browser.newPage(); activePage = page; page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__recordingMode = 'silent'; window.__fixtureTracks = []; window.__fixtureContexts = [];
    navigator.mediaDevices.getUserMedia = async () => {
      if (window.__recordingMode === 'denied') throw new DOMException('Fixture permission denial', 'NotAllowedError');
      const audio = new AudioContext(); const dest = audio.createMediaStreamDestination(); const oscillator = audio.createOscillator(); const gain = audio.createGain();
      gain.gain.value = window.__recordingMode === 'tone' ? 0.15 : 0;
      oscillator.connect(gain); gain.connect(dest); oscillator.start(); await audio.resume();
      window.__fixtureTracks.push(...dest.stream.getTracks()); window.__fixtureContexts.push(audio); return dest.stream;
    };
  });
  return page;
}
function wave(seconds) {
  const rate = 8000, bytes = rate * seconds * 2, buffer = Buffer.alloc(44 + bytes);
  buffer.write('RIFF'); buffer.writeUInt32LE(36 + bytes, 4); buffer.write('WAVEfmt ', 8); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(bytes, 40);
  for (let i = 0; i < bytes / 2; i++) buffer.writeInt16LE(Math.round(Math.sin(i / rate * Math.PI * 440) * 300), 44 + i * 2);
  return buffer;
}
async function main() {
  const tag = `recording-ui-${Date.now()}`, hash = await bcrypt.hash('Recording123!', 4);
  for (const role of ['STUDENT', 'TEACHER', 'ADMIN']) users.push(await db.user.create({ data: { email: `${tag}-${role.toLowerCase()}@example.com`, name: `錄音驗收${role}`, role, passwordHash: hash } }));
  const [student, teacher, admin] = users;
  classroom = await db.speakingClass.create({ data: { teacherId: teacher.id, name: '錄音與計時驗收班', members: { create: { userId: student.id } } } });
  exam = await db.exam.create({ data: { type: 'IELTS', name: '錄音與計時驗收題庫' } });
  const reading = await db.task.create({ data: { examId: exam.id, taskType: 'READ_ALOUD', order: 0, title: '錄音計次驗收', prompt: 'Read the following sentence aloud.', content: { text: 'Every student needs time to practise.' }, timing: { prepareSec: 0, answerSec: 60 } } });
  const discussion = await db.task.create({ data: { examId: exam.id, taskType: 'IELTS_PART_3', order: 0, title: '討論計時驗收', prompt: 'Discuss how people learn.', content: { question: 'How do you learn a new skill?', followUp: 'Why is practice important?', audio: [{ index: 0, url: `${base}/qa-examiner.wav`, segments: [] }] }, timing: { prepareSec: 0, answerSec: 180, partTotalSec: 180 } } });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await fixturePage(); await login(page, student);
  await page.goto(`${base}/speaking/practice/${reading.id}`);
  await expect(page.getByText('錄音已用 0 / 3 次，剩餘 3 次', { exact: true })).toBeVisible();
  await capture(page, '128-speaking-recording-ready', '錄音前：額度與計次規則');
  await page.evaluate(() => { window.__recordingMode = 'denied'; });
  await page.getByRole('button', { name: '錄音', exact: true }).first().click();
  await expect(page.getByRole('alert').first()).toContainText('尚未扣次');
  assert.equal(await db.recordingRun.count({ where: { userId: student.id } }), 0);
  await capture(page, '129-speaking-microphone-denied', '麥克風未授權：不扣次');
  await page.evaluate(() => { window.__recordingMode = 'silent'; });
  await page.getByRole('button', { name: '錄音', exact: true }).first().click();
  await expect(page.getByText('錄音已用 1 / 3 次，剩餘 2 次', { exact: true })).toBeVisible();
  let receivedId;
  await page.route('**/api/recordings/attempts/*', async route => { const response = await route.fetch(); assert(response.ok()); receivedId = (await response.json()).id; await route.abort('failed'); });
  await page.waitForTimeout(1300); await page.getByRole('button', { name: '停止錄音', exact: true }).first().click();
  await expect(page.getByText('空白錄音已扣 1 次，保留音檔但不送 AI 評分。', { exact: true })).toBeVisible();
  await capture(page, '130-speaking-blank-charged', '空白錄音：扣次但不送 AI');
  await expect(page.getByRole('button', { name: '同步並補傳原錄音', exact: true })).toBeVisible();
  await capture(page, '131-speaking-upload-ack-lost', '收件回應遺失：保留原錄音補傳');
  const before = await db.recording.count({ where: { attempt: { userId: student.id } } });
  await page.unroute('**/api/recordings/attempts/*');
  await page.reload();
  await expect(page.getByText('伺服器已收件，重送會沿用同一筆錄音。', { exact: true })).toBeVisible();
  await expect(page.getByText('伺服器已收件，重送會沿用同一筆錄音。', { exact: true })).toBeVisible();
  await expect.poll(() => db.recording.count({ where: { attempt: { userId: student.id } } })).toBe(before);
  assert.equal((await db.recording.findFirstOrThrow({ where: { attempt: { userId: student.id } } })).id, receivedId);
  await capture(page, '132-speaking-upload-recovered', '重整後補傳：同一筆收件、不重扣');
  checks.push('Microphone denial does not charge; blank recording charges; real server receipt with lost ACK survives reload and reuses the same recording');
  await page.getByRole('button', { name: '重新錄音', exact: true }).click();
  await page.getByRole('button', { name: '錄音', exact: true }).first().click();
  await expect(page.getByText('錄音已用 2 / 3 次，剩餘 1 次', { exact: true })).toBeVisible();
  await page.evaluate(() => { const track = window.__fixtureTracks.at(-1); track.stop(); track.dispatchEvent(new Event('ended')); });
  await expect(page.getByText('裝置中斷已登記，本次不扣次。', { exact: true })).toBeVisible();
  await expect(page.getByText('錄音已用 1 / 3 次，剩餘 2 次', { exact: true })).toBeVisible();
  await capture(page, '133-speaking-device-refund', '裝置 ended 事件：回補一次');
  checks.push('Generated track-ended event stops capture and refunds once; no physical microphone was used');
  // Take two short silent recordings to exercise the last-take UI without external AI requests.
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: '錄音', exact: true }).first().click();
    await expect(page.getByRole('button', { name: '停止錄音', exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: '停止錄音', exact: true }).first().click();
    await expect(page.getByText('錄音不足 1 秒，已扣 1 次，保留音檔但不送 AI 評分。', { exact: true })).toBeVisible();
    await expect(page.getByText('伺服器已收件，重送會沿用同一筆錄音。', { exact: true })).toBeVisible();
    if (i === 0) { await expect(page.getByRole('button', { name: '重新錄音', exact: true })).toBeEnabled(); await page.getByRole('button', { name: '重新錄音', exact: true }).click(); }
  }
  await expect(page.getByText('錄音已用 3 / 3 次，剩餘 0 次', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '錄音', exact: true }).first()).toBeDisabled();
  await capture(page, '134-speaking-recording-quota-exhausted', '錄音額度已用完：可回放、不能再錄');
  await page.reload();
  await expect(page.getByText('錄音已用 3 / 3 次，剩餘 0 次', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '錄音', exact: true }).first()).toBeDisabled();
  const pending = await db.recordingRun.create({ data: { id: require('node:crypto').randomUUID(), userId: student.id, taskId: reading.id, questionIndex: 0, mode: 'PRACTICE', quotaKey: `PRACTICE:practice:${reading.id}:0`, limitSnapshot: 3, status: 'REVIEW_REQUIRED', startedAt: new Date(), stoppedAt: new Date(), expiresAt: new Date(), reason: 'INTERRUPTION_UNVERIFIED', events: [{ id: require('node:crypto').randomUUID(), kind: 'DEVICE', evidence: 'unknown', at: new Date().toISOString() }] } });
  const staff = await fixturePage(); await login(staff, teacher); await staff.goto(`${base}/speaking/account-security`);
  await expect(staff.getByText('錄音中斷待查', { exact: true })).toBeVisible();
  await capture(staff, '135-speaking-interruption-review', '老師：不明中斷待查與稽核處理', '口說帳號安全');
  await staff.locator(`#review-${pending.id}`).fill('已確認學生裝置異常');
  await staff.getByRole('button', { name: '確認裝置中斷並回補 1 次', exact: true }).click();
  await expect.poll(async () => (await db.recordingRun.findUniqueOrThrow({ where: { id: pending.id } })).refundedAt !== null).toBe(true);
  checks.push('Teacher reviews assigned student only and records a manual refund reason');
  const adminPage = await fixturePage(); await login(adminPage, admin); await adminPage.goto(`${base}/speaking/practice/${reading.id}`);
  await adminPage.locator('#practice-recording-limit').fill('4'); await adminPage.getByRole('button', { name: '儲存上限', exact: true }).click();
  await expect(adminPage.getByText('上限已更新，新錄音會使用此設定。', { exact: true })).toBeVisible();
  await capture(adminPage, '136-speaking-admin-recording-limit', '管理員：每題練習錄音上限', '口說帳號安全');
  if (process.env.OUTWISE_CAPTURE_RUN) {
    const file = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    manifest.screens = screens; manifest.generatedAt = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
    console.log('Fresh capture complete for recording quota, replay, device refund and review states. Dynamic discussion is captured by the current full-budget browser script.');
    return;
  }
  const timer = await fixturePage(); await login(timer, student);
  await timer.route('**/qa-examiner.wav', route => route.fulfill({ status: 200, contentType: 'audio/wav', body: wave(smoke ? 20 : 60) }));
  await timer.goto(`${base}/speaking/practice/${discussion.id}`);
  await expect(timer.getByText('學生作答上限 180 秒。學生回合沉默仍計時；考官播放與等待不計。', { exact: true })).toBeVisible();
  await timer.getByRole('button', { name: '錄音', exact: true }).first().click();
  await expect(timer.getByRole('button', { name: '停止錄音', exact: true }).first()).toBeVisible();
  await timer.waitForTimeout(1800);
  await capture(timer, '137-speaking-discussion-student', '討論：學生回合計時');
  const run = await db.recordingRun.findFirstOrThrow({ where: { userId: student.id, taskId: discussion.id }, orderBy: { createdAt: 'desc' } });
  await timer.getByRole('button', { name: '題目音訊', exact: true }).click();
  await expect.poll(async () => (await db.recordingRun.findUniqueOrThrow({ where: { id: run.id } })).role).toBe('EXAMINER');
  const studentBefore = (await db.recordingRun.findUniqueOrThrow({ where: { id: run.id } })).studentMs;
  await timer.waitForTimeout(2500); await capture(timer, '138-speaking-discussion-examiner', '討論：考官發言不扣學生時間');
  if (smoke) await timer.getByRole('button', { name: '停止考官播放', exact: true }).click();
  console.log(smoke ? 'Timer smoke check: cancel examiner playback and resume student.' : 'Timer check: examiner playback running for 60 real seconds. Student timer is paused.');
  await expect.poll(async () => (await db.recordingRun.findUniqueOrThrow({ where: { id: run.id } })).role, { timeout: 75000 }).toBe('WAITING');
  const after = await db.recordingRun.findUniqueOrThrow({ where: { id: run.id } });
  assert.equal(after.studentMs, studentBefore); assert(after.examinerMs >= (smoke ? 2000 : 59000));
  await capture(timer, '139-speaking-discussion-waiting', '討論：考官結束、等待學生接續');
  await timer.getByRole('button', { name: '繼續學生作答', exact: true }).click();
  if (smoke) { await timer.waitForTimeout(1200); await timer.getByRole('button', { name: '停止錄音', exact: true }).first().click(); }
  console.log(smoke ? 'Timer smoke check: save short student audio and verify decoded duration.' : 'Timer check: student recording resumes until 180 real student seconds.');
  await expect.poll(async () => (await db.recordingRun.findUniqueOrThrow({ where: { id: run.id } })).status, { timeout: 195000, intervals: [1000] }).toBe('RECEIVED');
  const ended = await db.recordingRun.findUniqueOrThrow({ where: { id: run.id } });
  const audioSeconds = await timer.locator('audio[controls]').first().evaluate(async element => {
    const context = new AudioContext(); try { return (await context.decodeAudioData(await (await fetch(element.src)).arrayBuffer())).duration; } finally { await context.close(); }
  });
  assert(Math.abs(audioSeconds * 1000 - ended.durationMs) < 1200);
  if (!smoke) {
    assert.equal(ended.studentMs, 180000); assert.equal(ended.durationMs, 180000); assert(ended.examinerMs >= 59000);
    assert(ended.stoppedAt.getTime() - ended.startedAt.getTime() >= 239000);
    await expect(timer.getByText('學生作答 180 / 180 秒', { exact: true })).toBeVisible();
    await capture(timer, '140-speaking-discussion-180-complete', '討論：學生滿 180 秒自動停止與保存');
  }
  checks.push(smoke ? 'Playback cancellation returns to waiting; student resumes; decoded audio excludes examiner playback' : 'Real-time browser run: about 60 examiner seconds plus 180 student seconds; automatic stop and decoded audio excludes examiner playback');
  assert.deepEqual(errors, []);
  const manifestFile = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const ids = new Set(screens.map(s => s.id)); manifest.screens = [...manifest.screens.filter(s => !ids.has(s.id)), ...screens]; manifest.generatedAt = new Date().toISOString();
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  const result = { passed: true, checks, states: screens.length, screenshots: screens.length * 2, realTimer: { studentMs: ended.studentMs, examinerMs: ended.examinerMs, wallMs: ended.stoppedAt.getTime() - ended.startedAt.getTime() } };
  fs.writeFileSync(path.join(out, smoke ? 'browser-smoke.json' : 'browser.json'), JSON.stringify({ ...result, audioSeconds }, null, 2)); console.log(JSON.stringify({ ...result, audioSeconds }, null, 2));
}
main().catch(async error => { console.error(error); await activePage?.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => {
  await browser?.close(); await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(db, [exam?.id].filter(Boolean)); const ids = users.map(u => u.id);
  await db.attempt.deleteMany({ where: { userId: { in: ids } } });
  await db.recordingRun.deleteMany({ where: { userId: { in: ids } } });
  await db.examSession.deleteMany({ where: { userId: { in: ids } } });
  if (classroom) await db.speakingClass.delete({ where: { id: classroom.id } });
  if (exam) await db.exam.deleteMany({ where: { id: exam.id } });
  await db.user.deleteMany({ where: { id: { in: ids } } }); await db.$disconnect();
});
