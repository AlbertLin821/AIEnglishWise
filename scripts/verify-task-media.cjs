const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), { randomUUID } = require('node:crypto');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient } = require('../speaking/apps/api/node_modules/@prisma/client'), bcrypt = require('../speaking/apps/api/node_modules/bcryptjs'), dotenv = require('../server/node_modules/dotenv');
const { S3Client, DeleteObjectCommand } = require('../speaking/apps/api/node_modules/@aws-sdk/client-s3');
const root = path.resolve(__dirname, '..'), base = 'http://127.0.0.1:5196', apiBase = 'http://127.0.0.1:3002/api', env = dotenv.parse(fs.readFileSync(path.join(root, 'speaking/.env')));
const dbUrl = new URL(env.DATABASE_URL); assert(['localhost', '127.0.0.1'].includes(dbUrl.hostname) && dbUrl.pathname === '/speakingwise');
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } }), out = path.join(root, '_codex_artifacts/task-media'), review = require('./fresh-review-paths.cjs').output; fs.mkdirSync(out, { recursive: true });
const tag = `media-ui-${Date.now()}`, users = [], exams = [], screens = [], errors = [];
const endpoint = env.S3_ENDPOINT || 'http://localhost:9000'; assert(['localhost', '127.0.0.1'].includes(new URL(endpoint).hostname));
const storage = new S3Client({ region: env.S3_REGION || 'us-east-1', endpoint, forcePathStyle: true, credentials: { accessKeyId: env.S3_ACCESS_KEY || 'minioadmin', secretAccessKey: env.S3_SECRET_KEY || 'minioadmin' } });
let browser, page, classroom;
function wav() { const size = 32000, b = Buffer.alloc(44 + size); b.write('RIFF'); b.writeUInt32LE(36 + size, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(size, 40); for (let i = 0; i < size / 2; i++) b.writeInt16LE(Math.round(Math.sin(i / 8000 * 2 * Math.PI * 440) * 8000), 44 + i * 2); return b; }
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
async function request(token, method, route, body, status = 200) {
  const response = await fetch(apiBase + route, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) }, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
  if (response.status !== status) throw new Error(`${method} ${route}: ${response.status} expected ${status}: ${await response.text()}`);
  return response;
}
async function json(token, method, route, body, status = 200) { return (await request(token, method, route, body, status)).json(); }
function form(bytes, name, type) { const value = new FormData(); value.append('file', new Blob([bytes], { type }), name); return value; }
async function login(user) { const p = await browser.newPage(); p.on('pageerror', error => errors.push(error.message)); await p.goto(base + '/speaking/login'); await p.locator('#speaking-email').fill(user.email); await p.locator('#speaking-password').fill('Media123!'); await p.locator('form button[type=submit]').click(); await p.waitForURL('**/speaking/'); return p; }
async function capture(id, title) {
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group: '題目素材與評分參考保護', brandVersion: 'outwise-sections-v1', url: page.url(), note: '臨時驗收題目與帳號；音檔為程式產生的兩秒測試音，不是教材或 AI 語音。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) { await page.setViewportSize(viewport); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(review, file), fullPage: true }); screen.images[variant] = file; }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function main() {
  const hash = await bcrypt.hash('Media123!', 4);
  for (const role of ['ADMIN', 'STUDENT', 'TEACHER', 'STUDENT']) users.push(await db.user.create({ data: { email: `${tag}-${users.length}@example.com`, name: `素材驗收 ${role}`, role, passwordHash: hash } }));
  const tokens = await Promise.all(users.map(async user => (await json(null, 'POST', '/auth/login', { email: user.email, password: 'Media123!' })).accessToken));
  const [admin, student, teacher, outsider] = tokens;
  for (let index = 0; index < 2; index++) exams.push(await json(admin, 'POST', '/teaching/exams', { name: `素材驗收卷 ${index + 1}`, type: 'TOEIC' }, 201));
  const exam = exams[0];
  await request(student, 'POST', `/task-assets/exam/${exam.id}`, form(wav(), 'sound.wav', 'audio/wav'), 403);
  await request(teacher, 'POST', `/task-assets/exam/${exam.id}`, form(wav(), 'sound.wav', 'audio/wav'), 404);
  await request(admin, 'POST', `/task-assets/exam/${exam.id}`, form(Buffer.from('RIFF0000WAVEwrong'), 'fake.wav', 'audio/wav'), 400);
  await request(admin, 'POST', `/task-assets/exam/${exam.id}`, form(png, 'wrong.wav', 'audio/wav'), 400);
  const audio = await json(admin, 'POST', `/task-assets/exam/${exam.id}`, form(wav(), '驗收音檔.wav', 'audio/wav'), 201);
  const image = await json(admin, 'POST', `/task-assets/exam/${exam.id}`, form(png, '驗收圖片.png', 'image/png'), 201);
  assert.equal(audio.durationSeconds, 2); assert.equal(image.width, 1); assert(!JSON.stringify(audio).includes('objectKey'));
  await request(null, 'GET', `/task-assets/${audio.id}`, null, 401); await request(student, 'GET', `/task-assets/${audio.id}`, null, 404);
  const reference = { groundTruth: 'PRIVATE GROUND TRUTH 9182', factSheet: 'PRIVATE FACT SHEET 9182', referencePoints: ['PRIVATE POINT 9182'], discussionStrategy: 'PRIVATE STRATEGY 9182' };
  const body = { examId: exam.id, title: 'Listen and repeat 素材驗收', prompt: 'PRIVATE REPEAT TARGET 9182', taskType: 'LISTEN_AND_REPEAT', content: { sentences: [{ index: 1, text: 'PRIVATE REPEAT TARGET 9182' }], audio: [{ index: 0, url: audio.url, durationSeconds: 599, segments: [{ text: 'PRIVATE REPEAT TARGET 9182', url: audio.url }] }] }, timing: { answerSec: 60 }, hints: [], teacherReference: reference };
  await request(admin, 'POST', '/teaching/tasks', { ...body, examId: exams[1].id }, 400);
  const task = await json(admin, 'POST', '/teaching/tasks', body, 201); assert.equal(task.content.audio[0].durationSeconds, 2);
  const picture = await json(admin, 'POST', '/teaching/tasks', { ...body, title: '圖片與評分參考驗收', taskType: 'DESCRIBE_PICTURE', prompt: 'Describe this test image.', content: { imageUrl: image.url, imageAlt: '驗收用一像素圖片' } }, 201);
  const chart = await json(admin, 'POST', '/teaching/tasks', { ...body, title: '圖表資訊題素材驗收', taskType: 'RESPOND_USING_INFORMATION', prompt: 'Use the chart to answer the question.', content: { imageUrl: image.url, imageAlt: '介面驗收圖表，非正式題目', questions: [{ no: 1, text: 'What does the chart show?' }] } }, 201);
  const publicTask = await json(null, 'GET', `/exams/tasks/${task.id}`); assert(!/PRIVATE|teacherReference|segments/.test(JSON.stringify(publicTask))); assert.equal(publicTask.content.audio[0].durationSeconds, 2);
  await request(student, 'GET', `/task-assets/${audio.id}`); await request(student, 'DELETE', `/task-assets/${audio.id}`, null, 403);
  const practice = await json(student, 'POST', '/recording-runs', { id: randomUUID(), taskId: task.id, questionIndex: 0, mode: 'PRACTICE' }, 201);
  assert(!/PRIVATE|assessmentSnapshot|teacherReference/.test(JSON.stringify(await json(student, 'GET', `/attempts/${practice.attemptId}`))));
  classroom = await db.speakingClass.create({ data: { name: '素材發布驗收班', teacherId: users[2].id, members: { create: { userId: users[1].id } } } });
  await json(teacher, 'POST', `/teaching/classes/${classroom.id}/publications`, { examId: exam.id, maxRuns: 2, feedbackLocale: 'ZH_TW', active: true }, 201);
  const session = await json(student, 'POST', '/sessions', { examId: exam.id, classId: classroom.id }, 201);
  await json(admin, 'PATCH', `/teaching/tasks/${task.id}`, { ...body, teacherReference: { ...reference, groundTruth: 'CHANGED PRIVATE REFERENCE' } });
  const sessionData = await json(student, 'GET', `/sessions/${session.id}`); assert(!/PRIVATE|teacherReference|segments/.test(JSON.stringify(sessionData))); assert.equal(sessionData.unit.listenSec, 2);
  const item = await db.examSessionItem.findFirstOrThrow({ where: { sessionId: session.id, taskId: task.id } }); await db.examSessionItem.update({ where: { id: item.id }, data: { state: { ...item.state, startedAt: Date.now() - 4000 } } });
  const reserved = await json(student, 'POST', '/recording-runs', { id: randomUUID(), taskId: task.id, questionIndex: 0, mode: 'EXAM', sessionId: session.id }, 201);
  const persisted = await db.attempt.findUniqueOrThrow({ where: { id: reserved.attemptId } }); assert.equal(persisted.assessmentSnapshot.teacherReference.groundTruth, reference.groundTruth);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await login(users[0]); await page.goto(base + '/speaking/teaching?section=tasks'); await page.getByRole('combobox', { name: '題庫編輯', exact: true }).selectOption(task.id); await page.getByText('教師評分參考', { exact: true }).click(); await expect(page.getByLabel('標準答案／Ground Truth', { exact: true })).toHaveValue('CHANGED PRIVATE REFERENCE'); await capture('191-task-media-editor', '題目素材庫、逐題音檔與教師評分參考');
  await expect(page.getByRole('button', { name: '上傳素材', exact: true })).toBeDisabled();
  await page.locator('fieldset details summary').click(); await page.locator('fieldset li').filter({ hasText: '驗收音檔.wav' }).getByRole('button', { name: '移出素材庫', exact: true }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await expect(page.getByRole('button', { name: '取消', exact: true })).toBeFocused(); await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByLabel('選擇素材檔案', { exact: true }).setInputFiles({ name: '瀏覽器上傳.png', mimeType: 'image/png', buffer: png }); await page.getByRole('button', { name: '上傳素材', exact: true }).click(); await expect(page.locator('fieldset li').filter({ hasText: '瀏覽器上傳.png' })).toHaveCount(1);
  await page.getByLabel('標準答案／Ground Truth', { exact: true }).fill('UI SAVED PRIVATE REFERENCE'); await page.getByRole('button', { name: '儲存', exact: true }).click(); await expect(page.getByText('已儲存', { exact: true })).toBeVisible(); assert.equal((await db.task.findUniqueOrThrow({ where: { id: task.id } })).teacherReference.groundTruth, 'UI SAVED PRIVATE REFERENCE');
  for (const [locale, label] of [['en', 'Ground truth'], ['vi', 'Đáp án chuẩn']]) { await page.getByRole('button', { name: 'ZH / EN / VI', exact: true }).click(); await page.getByRole('menuitemradio', { name: locale === 'en' ? 'English' : 'Tiếng Việt', exact: true }).click(); await expect(page.getByLabel(label, { exact: true })).toHaveValue('UI SAVED PRIVATE REFERENCE'); }
  await page.getByRole('button', { name: 'ZH / EN / VI', exact: true }).click(); await page.getByRole('menuitemradio', { name: '繁體中文', exact: true }).click();
  await page.getByRole('combobox', { name: '題庫編輯', exact: true }).selectOption(picture.id); await expect.poll(() => page.locator('fieldset img').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true); await capture('192-task-media-image', '題目圖片上傳後以登入權限預覽');
  page = await login(users[1]); await page.goto(base + `/speaking/practice/${task.id}`); await expect(page.getByRole('button', { name: '題目音訊', exact: true })).toBeVisible(); assert(!(await page.locator('body').innerText()).includes('PRIVATE'));
  await page.getByRole('button', { name: '題目音訊', exact: true }).click(); await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('audio')].some(audio => !audio.paused) || performance.getEntriesByType('resource').some(entry => entry.name.includes('/task-assets/')))).toBe(true); await capture('193-repeat-target-protected', '學生跟讀：播放音檔，不傳送標準句或教師參考');
  await json(admin, 'DELETE', `/task-assets/${audio.id}`); assert(!(await json(admin, 'GET', `/task-assets/exam/${exam.id}`)).some(asset => asset.id === audio.id));
  await json(admin, 'PATCH', `/teaching/tasks/${task.id}`, { ...body, content: { sentences: body.content.sentences, audio: [] } });
  await request(student, 'GET', `/task-assets/${audio.id}`); await request(outsider, 'GET', `/task-assets/${audio.id}`, null, 404);
  await page.goto(base + `/speaking/mock?session=${session.id}`); assert(!(await page.locator('body').innerText()).includes('PRIVATE')); await capture('194-published-media-retained', '已發布測驗：保留原音檔與私有參考快照');
  await page.goto(base + `/speaking/practice/${chart.id}`); await expect.poll(() => page.getByAltText('介面驗收圖表，非正式題目').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true); await expect(page.getByText('What does the chart show?', { exact: true }).first()).toBeVisible(); await capture('196-information-chart-image', '資訊回答：上傳圖表與子題，教師 Fact Sheet 不傳學生');
  await page.goto(base + `/speaking/practice/${task.id}`); await expect(page.getByRole('button', { name: '錄音', exact: true }).first()).toBeDisabled(); await capture('195-repeat-missing-audio', '未附音檔的跟讀題：停止開放作答');
  const savedImageAnswer = await db.attempt.create({ data: { userId: users[1].id, taskId: picture.id, mode: 'PRACTICE', status: 'SCORED', submittedAt: new Date(), assessmentSnapshot: { content: { imageUrl: image.url }, teacherReference: reference }, recordings: { create: { objectKey: 'pending', mimeType: 'audio/wav', sizeBytes: 0, durationMs: 0, status: 'FAILED', error: 'UI_FIXTURE_NO_RECORDING' } }, score: { create: { overall: 60, dimensions: {}, details: { provider: 'ui-fixture', questionSnapshot: { teacherReference: reference }, strengths: [], improvements: [] }, model: 'ui-fixture', promptVersion: 'security-fixture' } } }, include: { recordings: true } });
  for (const route of ['/attempts', `/recordings/${savedImageAnswer.recordings[0].id}`, '/attempts/portfolio']) assert(!/PRIVATE|teacherReference|questionSnapshot/.test(JSON.stringify(await json(student, 'GET', route))), route);
  await page.goto(base + '/speaking/progress'); await page.locator('.outwise-portfolio summary').click(); await page.getByRole('button', { name: '預覽歷程', exact: true }).click(); await expect(page.getByRole('button', { name: '列印／儲存 PDF', exact: true })).toBeEnabled(); await expect.poll(() => page.locator('.outwise-portfolio iframe').evaluate(frame => [...frame.contentDocument.images].every(image => image.complete && image.naturalWidth > 0))).toBe(true);
  assert.deepEqual(errors, []);
  const manifestFile = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(manifestFile)), ids = new Set(screens.map(screen => screen.id)); manifest.screens = [...manifest.screens.filter(screen => !ids.has(screen.id)), ...screens]; manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  const report = { passed: true, states: screens.length, screenshots: screens.length * 2, checks: ['Admin-only actual upload, valid PNG/WAV metadata and corrupt or mismatched files rejected', 'Unattached staged assets are private; authentication required; cross-assessment links rejected', 'Repeat targets, segment text and teacher references removed from public task, session and attempt APIs', 'Verified audio duration replaces client duration and controls listening phase', 'Published grading reference survives edits; archived media remains available only to its historical students or staff', 'Browser upload and teacher-reference save; authorized audio/image playback and desktop/mobile overflow checked', 'Image-only information tasks; private-image portfolio print; old score snapshots excluded; missing repeat audio disables recording'] }; fs.writeFileSync(path.join(out, 'browser.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
}
main().catch(async error => { console.error(error, { browserErrors: errors }); await page?.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => {
  await browser?.close();
  const examIds = exams.map(exam => exam.id), userIds = users.map(user => user.id);
  if (examIds.length) {
    const assets = await db.taskAsset.findMany({ where: { examId: { in: examIds } } });
    for (const asset of assets) await storage.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET || 'speakingwise-audio', Key: asset.objectKey }));
    await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(db, examIds);
    await db.attempt.deleteMany({ where: { userId: { in: userIds } } }); await db.recordingRun.deleteMany({ where: { userId: { in: userIds } } });
    await db.examSession.deleteMany({ where: { userId: { in: userIds } } }); await db.taskAsset.deleteMany({ where: { examId: { in: examIds } } }); await db.exam.deleteMany({ where: { id: { in: examIds } } });
  }
  if (classroom) await db.speakingClass.delete({ where: { id: classroom.id } }); if (userIds.length) await db.user.deleteMany({ where: { id: { in: userIds } } }); await db.$disconnect();
});
