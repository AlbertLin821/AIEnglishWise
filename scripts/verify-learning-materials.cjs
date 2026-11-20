const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient: WritingClient } = require('../server/node_modules/@prisma/client');
const { PrismaPg } = require('../server/node_modules/@prisma/adapter-pg');
const { Pool } = require('../server/node_modules/pg');
const { PrismaClient: SpeakingClient } = require('../speaking/apps/api/node_modules/@prisma/client');
const dotenv = require('../server/node_modules/dotenv');
const bcrypt = require('../speaking/apps/api/node_modules/bcryptjs');
const root = path.resolve(__dirname, '..'), base = 'http://127.0.0.1:5196';
const we = dotenv.parse(fs.readFileSync(path.join(root, 'server/.env'), 'utf8')), se = dotenv.parse(fs.readFileSync(path.join(root, 'speaking/.env'), 'utf8'));
for (const [database, name] of [[we.DB_URL || we.DATABASE_URL, '/writewise_ui_development'], [se.DATABASE_URL, '/speakingwise']]) { const url = new URL(database); if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname !== name) throw new Error('Only local development databases allowed'); }
const pool = new Pool({ connectionString: we.DB_URL || we.DATABASE_URL });
const w = new WritingClient({ adapter: new PrismaPg(pool) }), s = new SpeakingClient({ datasources: { db: { url: se.DATABASE_URL } } });
const review = require('./fresh-review-paths.cjs').output, out = path.join(root, '_codex_artifacts/learning-materials'); fs.mkdirSync(out, { recursive: true });
const checks = [], screens = [], errors = [], ws = [], wt = [], su = [], copyIds = [];
let wc, wx, sx, browser, activePage;
const example = '我喜歡在圖書館讀書，因為環境安靜。';
const rows = [{ sentence: 'I enjoy the library.', explanation: '先用主詞與動詞清楚表達喜歡的地點。' }, { sentence: 'It is quiet.', explanation: '再用簡單句補充原因，讓前後內容連貫。' }];
async function call(platform, endpoint, token, method = 'GET', body, expected = 200) {
  const response = await fetch(`${platform === 's' ? `${base}/speaking/api` : 'http://127.0.0.1:3000/api'}${endpoint}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) });
  const bytes = Buffer.from(await response.arrayBuffer()); let data; try { data = JSON.parse(bytes.toString()); } catch { data = bytes; }
  assert.equal(response.status, expected, `${platform} ${method} ${endpoint}: ${bytes.toString().slice(0, 200)}`);
  if (method === 'GET' && expected === 200 && /\/(question-materials|learning-materials)\//.test(endpoint)) assert.equal(response.headers.get('cache-control'), 'private, no-store');
  return data;
}
async function check(name, action) { await action(); checks.push(name); console.log(`PASS ${name}`); }
function wav() { const b = Buffer.alloc(8044); b.write('RIFF'); b.writeUInt32LE(8036, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(8000, 40); return b; }
async function capture(page, id, title, group = '交卷後範例與解析') {
  activePage = page;
  assert(!/\b(?:writewise|speakwise|speakingwise)\b/i.test(await page.locator('body').innerText()), 'Old product name is still visible');
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group, brandVersion: 'outwise-sections-v1', url: page.url(), note: '本批臨時帳號、自產音檔與教材。交卷狀態為驗收資料，未執行正式 AI 評分。中文範例與逐句解析皆選填。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) { await page.setViewportSize(viewport); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); await page.evaluate(() => document.fonts.ready); const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(review, file), fullPage: true }); screen.images[variant] = file; }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function page() { const value = await browser.newPage(); activePage = value; value.on('pageerror', e => errors.push(e.message)); return value; }
async function speakingLogin(p, user) { await p.goto(`${base}/speaking/login`); await p.locator('header select').selectOption('zh-TW'); await p.locator('#speaking-email').fill(user.email); await p.locator('#speaking-password').fill('Materials123!'); await p.locator('form button[type=submit]').click(); await p.waitForURL('**/speaking/'); }
async function main() {
  const tag = `materials-${Date.now()}`, hash = await bcrypt.hash('Materials123!', 4);
  for (const role of ['admin', 'teacher']) wt.push(await w.teacher.create({ data: { email: `${tag}-${role}@example.com`, name: `教材驗收${role}`, passwordHash: hash, role } }));
  wc = await w.class.create({ data: { name: '教材驗收班', createdBy: wt[0].id, teachers: { create: { teacherId: wt[0].id, role: 'owner' } } } });
  for (let i = 0; i < 2; i++) ws.push(await w.student.create({ data: { studentId: `${tag}-${i}`, accountKey: `${tag}-${i}`, name: `教材驗收學生${i}`, passwordHash: hash, classes: { create: { classId: wc.id } } } }));
  wx = await w.exam.create({ data: { title: '寫作教材驗收', createdBy: wt[0].id, kind: 'assessment', status: 'published', timeLimit: 10, startTime: new Date(Date.now() - 1000), endTime: new Date(Date.now() + 86400000), examClasses: { create: { classId: wc.id } }, questions: { create: { type: 'essay_writing', content: 'Write about a place you enjoy.', orderNum: 1, timeLimit: 10 } } }, include: { questions: true } });
  const question = wx.questions[0];
  const wsession = await w.examSession.create({ data: { examId: wx.id, studentId: ws[0].id, status: 'in_progress', startedAt: new Date(), answers: { create: { questionId: question.id, content: 'I enjoy the library.' } } } });
  for (const role of ['ADMIN', 'TEACHER', 'STUDENT', 'STUDENT']) su.push(await s.user.create({ data: { email: `${tag}-${role.toLowerCase()}-${su.length}@example.com`, name: `口說教材驗收${role}`, role, passwordHash: hash } }));
  sx = await s.exam.create({ data: { name: '口說教材驗收', type: 'TOEIC', sections: { create: { title: '教材驗收題組', order: 1 } } }, include: { sections: true } });
  const task = await s.task.create({ data: { examId: sx.id, sectionId: sx.sections[0].id, taskType: 'READ_ALOUD', order: 0, title: '口說教材驗收題', prompt: 'Read about a place you enjoy.', content: { text: 'I enjoy the library.' }, timing: { prepareSec: 0, answerSec: 30 } } });
  const ss = await s.examSession.create({ data: { userId: su[2].id, examId: sx.id, mode: 'EXAM', status: 'IN_PROGRESS', startedAt: new Date(), endsAt: new Date(Date.now() + 600000), items: { create: { taskId: task.id, order: 0, state: { task: { title: task.title, prompt: task.prompt, taskType: task.taskType, content: task.content }, done: true, unitIndex: 1, units: [{ index: 0, prompt: task.prompt, answerSec: 30, prepareSec: 0, readSec: 0, listenSec: 0, bufferSec: 0 }], skipped: [], startedAt: Date.now() } } } } });
  const attempt = await s.attempt.create({ data: { taskId: task.id, userId: su[2].id, mode: 'EXAM', sessionId: ss.id, status: 'SUBMITTED', submittedAt: new Date() } });
  const wa = (await call('w', '/auth/login', null, 'POST', { email: wt[0].email, password: 'Materials123!' }, 201)).accessToken;
  const wo = (await call('w', '/auth/login', null, 'POST', { email: wt[1].email, password: 'Materials123!' }, 201)).accessToken;
  const wstudent = (await call('w', '/auth/student/verify', null, 'POST', { studentId: ws[0].studentId, password: 'Materials123!' }, 201)).accessToken;
  const wother = (await call('w', '/auth/student/verify', null, 'POST', { studentId: ws[1].studentId, password: 'Materials123!' }, 201)).accessToken;
  const tokens = []; for (const user of su) tokens.push((await call('s', '/auth/login', null, 'POST', { email: user.email, password: 'Materials123!' })).accessToken);
  const wp = `/question-materials/${question.id}`, sp = `/learning-materials/${task.id}`;
  await check('Materials are optional; existing questions remain empty without changing their prompts', async () => { assert.equal((await call('w', wp, wa)).version, 0); assert.equal((await call('s', sp, tokens[0])).hasAudio, false); });
  await check('Students and unauthorised teachers cannot edit shared question-bank materials', async () => { for (const [platform, path, studentToken, teacherToken] of [['w', wp, wstudent, wo], ['s', sp, tokens[2], tokens[1]]]) { await call(platform, path, studentToken, 'PUT', { exampleZh: example, explanations: rows, version: 0 }, 403); await call(platform, path, teacherToken, 'PUT', { exampleZh: example, explanations: rows, version: 0 }, platform === 's' ? 404 : 403); } await call('w', wp, wo, 'GET', null, 403); });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  if (process.env.REFRESH_BRAND === '1') {
    const entrance = await page();
    for (const [route, id, title, section] of [['/speaking/login', '01-speaking-login', 'Speaking 登入', 'Speaking'], ['/speaking/forgot-password', '02-speaking-register', 'Speaking 忘記密碼（取代公開註冊）', 'Speaking'], ['/speaking/writing/login', '03-writing-entry', 'Writing 身分選擇', 'Writing'], ['/student/login', '04-student-login', 'Writing 學生登入', 'Writing'], ['/teacher/login', '05-teacher-login', 'Writing 老師登入', 'Writing'], ['/teacher/forgot-password', '06-forgot-password', 'Writing 忘記密碼', 'Writing'], ['/teacher/reset-password', '07-reset-password', 'Writing 重設密碼', 'Writing']]) {
      await entrance.goto(base + route);
      await expect(entrance.locator('header').first()).toContainText(section);
      await expect.poll(() => entrance.title()).toContain(`OutWise AI | ${section}`);
      await capture(entrance, id, title, '入口');
    }
    await entrance.goto(`${base}/speaking/login`);
    for (const locale of ['en', 'vi', 'zh-TW']) { await entrance.locator('header select').selectOption(locale); assert(!/\b(?:writewise|speakwise|speakingwise)\b/i.test(await entrance.locator('body').innerText())); }
  }
  const admin = await page(); await admin.goto(`${base}/teacher/login`); await admin.locator('#teacher-email').fill(wt[0].email); await admin.locator('#teacher-password').fill('Materials123!'); await admin.locator('form button[type=submit]').click(); await admin.waitForURL(/\/teacher\/(overview|dashboard)$/);
  await admin.goto(`${base}/teacher/questions?examId=${wx.id}`); await admin.getByRole('button', { name: '範例與逐句解析', exact: true }).click();
  await admin.getByLabel('中文範例（選填）', { exact: true }).fill(example);
  for (let i = 0; i < rows.length; i++) { await admin.getByRole('button', { name: '新增一句解析', exact: true }).click(); await admin.getByLabel(`原句 ${i + 1}`, { exact: true }).fill(rows[i].sentence); await admin.getByLabel(`中文解析 ${i + 1}`, { exact: true }).fill(rows[i].explanation); }
  await admin.getByRole('button', { name: '儲存範例與解析', exact: true }).click(); await expect(admin.getByText('教材已儲存。', { exact: true })).toBeVisible(); await capture(admin, '145-writing-material-editor', '寫作題庫：中文範例與逐句解析');
  const sad = await page(); await speakingLogin(sad, su[0]);
  if (process.env.REFRESH_BRAND === '1') {
    await capture(sad, '50-speaking-home', 'Speaking 首頁', '入口');
    await sad.getByRole('button', { name: /ZH.*EN.*VI/ }).click();
    await sad.getByRole('menuitemradio', { name: 'English' }).click();
    await capture(sad, '80-home-en', 'Speaking 首頁：en', '口說三語');
    await sad.getByRole('button', { name: /ZH.*EN.*VI/ }).click();
    await sad.getByRole('menuitemradio', { name: 'Tiếng Việt' }).click();
    await capture(sad, '80-home-vi', 'Speaking 首頁：vi', '口說三語');
    await sad.getByRole('button', { name: /ZH.*EN.*VI/ }).click();
    await sad.getByRole('menuitemradio', { name: '繁體中文' }).click();
  }
  await sad.goto(`${base}/speaking/teaching?section=tasks`);
  await sad.locator('select').filter({ has: sad.locator(`option[value="${task.id}"]`) }).selectOption(task.id);
  await sad.getByLabel('中文範例（選填）', { exact: true }).fill(example);
  for (let i = 0; i < rows.length; i++) { await sad.getByRole('button', { name: '新增一句解析', exact: true }).click(); await sad.getByLabel(`原句 ${i + 1}`, { exact: true }).fill(rows[i].sentence); await sad.getByLabel(`中文解析 ${i + 1}`, { exact: true }).fill(rows[i].explanation); }
  await sad.getByRole('button', { name: '儲存範例與解析', exact: true }).click(); await expect(sad.getByText('教材已儲存。', { exact: true })).toBeVisible();
  await sad.getByLabel('上傳或更換音檔', { exact: true }).setInputFiles({ name: '中文範例.wav', mimeType: 'audio/wav', buffer: wav() });
  await expect(sad.getByText('中文範例.wav', { exact: true })).toBeVisible(); await capture(sad, '146-speaking-material-editor', '口說題庫：範例、逐句解析與音檔上傳');
  await check('Administrator UI saves Chinese examples and multiple sentence explanations; speaking uploads real private WAV audio', async () => { assert.equal((await call('w', wp, wa)).exampleZh, example); const data = await call('s', sp, tokens[0]); assert.equal(data.explanations.length, 2); assert.equal(data.hasAudio, true); assert.equal(data.audioKey, undefined); });
  await check('Unsubmitted writing and speaking assessments cannot read text or audio, even after recording submission', async () => { await call('w', `${wp}?sessionId=${wsession.id}`, wstudent, 'GET', null, 403); await call('w', `${wp}?sessionId=Infinity`, wstudent, 'GET', null, 403); await call('s', `${sp}?attemptId=${attempt.id}`, tokens[2], 'GET', null, 403); await call('s', `${sp}/audio?sessionId=${ss.id}`, tokens[2], 'GET', null, 403); });
  const studentS = await page(); await speakingLogin(studentS, su[2]); await studentS.goto(`${base}/speaking/progress/${attempt.id}`); await expect(studentS.getByText('交卷後才能查看範例與解析。', { exact: true })).toBeVisible(); await capture(studentS, '147-speaking-material-locked', '口說：整份測驗未交卷，教材鎖定');
  const studentW = await page(); await studentW.goto(`${base}/student/login`); await studentW.locator('#student-id').fill(ws[0].studentId); await studentW.locator('#student-password').fill('Materials123!'); await studentW.locator('form button[type=submit]').click(); await studentW.getByRole('dialog').getByRole('button', { name: '確認進入考試' }).click(); await studentW.waitForURL('**/student/exams'); await studentW.goto(`${base}/student/result/${wx.id}`);
  await expect(studentW.getByText('交卷後才能查看範例與解析。', { exact: true })).toBeVisible(); await capture(studentW, '149-writing-material-locked', '寫作：未交卷，範例與解析鎖定');
  await w.examSession.update({ where: { id: wsession.id }, data: { status: 'submitted', submittedAt: new Date() } }); await s.examSession.update({ where: { id: ss.id }, data: { status: 'SUBMITTED', submittedAt: new Date() } });
  await check('Only the submitting student can read their completed paper materials and private audio', async () => { assert.equal((await call('w', `${wp}?sessionId=${wsession.id}`, wstudent)).exampleZh, example); assert.equal((await call('s', `${sp}?attemptId=${attempt.id}`, tokens[2])).exampleZh, example); assert.deepEqual(await call('s', `${sp}/audio?sessionId=${ss.id}`, tokens[2]), wav()); await call('w', `${wp}?sessionId=${wsession.id}`, wother, 'GET', null, 403); await call('s', `${sp}?sessionId=${ss.id}`, tokens[3], 'GET', null, 403); await call('s', `${sp}/audio?attemptId=${attempt.id}`, tokens[3], 'GET', null, 403); await call('s', `${sp}/audio`, null, 'GET', null, 401); });
  await studentS.reload(); await expect(studentS.getByText(example, { exact: true })).toBeVisible(); await studentS.getByRole('button', { name: '載入範例音檔', exact: true }).click(); const player = studentS.getByLabel('範例音檔', { exact: true }); await expect(player).toBeVisible(); await expect.poll(() => player.evaluate(a => a.readyState)).toBeGreaterThan(0); assert.equal(await player.evaluate(a => a.duration), 0.5); await player.evaluate(a => a.play()); await player.evaluate(a => a.pause()); await capture(studentS, '148-speaking-material-open', '口說交卷後：中文範例、逐句解析與音檔播放');
  await studentW.reload(); await expect(studentW.getByText(example, { exact: true })).toBeVisible(); await expect(studentW.getByText(rows[1].explanation, { exact: true })).toBeVisible(); await capture(studentW, '150-writing-material-open', '寫作交卷後：中文範例與逐句對照解析');
  await check('Question APIs do not embed material answers; stale writes and malformed rows are rejected', async () => { const prompt = await call('s', `/exams/tasks/${task.id}`, tokens[2]); assert(!JSON.stringify(prompt).includes(example)); await call('w', wp, wa, 'PUT', { exampleZh: 'stale', explanations: [], version: 0 }, 409); await call('s', sp, tokens[0], 'PUT', { exampleZh: 'stale', explanations: [], version: 0 }, 409); await call('w', wp, wa, 'PUT', { exampleZh: '', explanations: [{ sentence: 'missing' }], version: 1 }, 400); });
  await check('Fake audio and oversized files are rejected; students cannot upload audio', async () => { const material = await call('s', sp, tokens[0]); for (const [bytes, token, status] of [[Buffer.from('<script>fake</script>'), tokens[0], 400], [wav(), tokens[2], 403], [Buffer.alloc(20 * 1024 * 1024 + 1), tokens[0], 413]]) { const form = new FormData(); form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'fake.wav'); form.append('version', String(material.version)); await call('s', `${sp}/audio`, token, 'POST', form, status); } });
  await check('Copying a writing paper copies its learning material independently', async () => { const copy = await call('w', `/exams/${wx.id}/copy`, wa, 'POST', {}, 201); copyIds.push(copy.id); const copied = await w.question.findFirstOrThrow({ where: { examId: copy.id }, include: { learningMaterial: true } }); assert.equal(copied.learningMaterial.exampleZh, example); });
  await check('Examples render markup as plain text in both platforms', async () => {
    const text = '<img src=x onerror="window.materialInjected=true">';
    for (const [platform, endpoint, token] of [['w', wp, wa], ['s', sp, tokens[0]]]) { const current = await call(platform, endpoint, token); await call(platform, endpoint, token, 'PUT', { exampleZh: text, explanations: rows, version: current.version }); }
    for (const p of [studentW, studentS]) { await p.reload(); await expect(p.getByText(text, { exact: true })).toBeVisible(); assert.equal(await p.locator('img[src="x"]').count(), 0); assert.equal(await p.evaluate(() => window.materialInjected), undefined); }
  });
  await check('Long unbroken example text wraps within the mobile viewport in both platforms', async () => {
    const text = 'LongExample'.repeat(80);
    for (const [platform, endpoint, token] of [['w', wp, wa], ['s', sp, tokens[0]]]) { const current = await call(platform, endpoint, token); await call(platform, endpoint, token, 'PUT', { exampleZh: text, explanations: rows, version: current.version }); }
    for (const p of [studentW, studentS]) { await p.setViewportSize({ width: 390, height: 844 }); await p.reload(); await expect(p.getByText(text, { exact: true })).toBeVisible(); await expect.poll(() => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); }
  });
  await check('Examples and explanations can both be cleared; removing speaking audio hides its player', async () => { const a = await call('w', wp, wa); await call('w', wp, wa, 'PUT', { exampleZh: '', explanations: [], version: a.version }); const b = await call('s', sp, tokens[0]); await call('s', sp, tokens[0], 'PUT', { exampleZh: '', explanations: [], version: b.version, removeAudio: true }); await call('s', `${sp}/audio?sessionId=${ss.id}`, tokens[2], 'GET', null, 404); });
  await studentW.reload(); await expect(studentW.getByText('尚未提供範例與解析。', { exact: true })).toBeVisible(); await capture(studentW, '151-writing-material-empty', '寫作教材選填：未提供時的空狀態');
  await studentS.reload(); await expect(studentS.getByText('尚未提供範例、解析或音檔。', { exact: true })).toBeVisible(); await capture(studentS, '152-speaking-material-empty', '口說教材選填：文字及音檔皆空');
  if (process.env.REFRESH_BRAND === '1') {
    await studentS.goto(`${base}/speaking/practice/${task.id}`);
    await expect(studentS.getByRole('heading', { name: task.title, exact: true })).toBeVisible();
    await studentS.setViewportSize({ width: 1440, height: 1000 }); await studentS.screenshot({ path: path.join(root, 'client/public/home/speaking.png') });
    const preview = await w.exam.create({ data: { title: 'Writing · 寫作練習示範', createdBy: wt[0].id, kind: 'practice', status: 'published', timeLimit: 10, startTime: new Date(Date.now() - 1000), endTime: new Date(Date.now() + 86400000), examClasses: { create: { classId: wc.id } }, questions: { create: { type: 'essay_writing', content: 'Write about a place you enjoy. Explain why it matters to you.', orderNum: 1 } } } }); copyIds.push(preview.id);
    await studentW.goto(`${base}/student/practice/${preview.id}`);
    await expect(studentW.getByText(preview.title, { exact: true })).toBeVisible();
    await studentW.setViewportSize({ width: 1440, height: 1000 }); await studentW.screenshot({ path: path.join(root, 'client/public/home/writing.png') });
    const home = await page(); await home.goto(base + '/'); await expect(home.locator('.ow-brand').first()).toHaveText('OutWise AI');
    await home.locator('figure img').evaluate(img => img.decode()); await capture(home, '153-outwise-unified-home', 'OutWise AI：Speaking／Writing 統一入口', '入口');
  }
  assert.deepEqual(errors, []);
  const file = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(file, 'utf8')), ids = new Set(screens.map(x => x.id)); manifest.screens = [...manifest.screens.filter(x => !ids.has(x.id)), ...screens]; manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  const result = { passed: true, tests: checks.length, checks, states: screens.length, screenshots: screens.length * 2, data: 'temporary fixtures and generated 0.5-second WAV; submission states seeded, no AI scoring' }; fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2));
}
main().catch(async error => { console.error(error); await activePage?.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => {
  await browser?.close(); await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(s, [sx?.id].filter(Boolean)); await require('./test-fixture-cleanup.cjs').deleteWritingFixtures(w, [...copyIds,wx?.id].filter(Boolean));
  const ids = su.map(x => x.id); await s.attempt.deleteMany({ where: { userId: { in: ids } } }); await s.examSession.deleteMany({ where: { userId: { in: ids } } }); if (sx) await s.exam.deleteMany({ where: { id: sx.id } }); await s.user.deleteMany({ where: { id: { in: ids } } });
  await w.examSession.deleteMany({ where: { studentId: { in: ws.map(x => x.id) } } }); await w.exam.deleteMany({ where: { id: { in: [...copyIds, ...(wx ? [wx.id] : [])] } } }); await w.student.deleteMany({ where: { id: { in: ws.map(x => x.id) } } }); if (wc) await w.class.delete({ where: { id: wc.id } }); await w.teacher.deleteMany({ where: { id: { in: wt.map(x => x.id) } } }); await s.$disconnect(); await w.$disconnect(); await pool.end();
});
