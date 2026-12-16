const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), { randomUUID } = require('node:crypto');
const { chromium, expect } = require('../client/node_modules/@playwright/test'), dotenv = require('../server/node_modules/dotenv'), bcrypt = require('../server/node_modules/bcryptjs');
const { PrismaClient: SpeakingClient } = require('../speaking/apps/api/node_modules/@prisma/client');
const { PrismaClient: WritingClient } = require('../server/node_modules/@prisma/client'), { PrismaPg } = require('../server/node_modules/@prisma/adapter-pg'), { Pool } = require('../server/node_modules/pg');
const root = path.resolve(__dirname, '..'), base = 'http://127.0.0.1:5196', se = dotenv.parse(fs.readFileSync(path.join(root, 'speaking/.env'))), we = dotenv.parse(fs.readFileSync(path.join(root, 'server/.env'))), writingUrl = we.DB_URL || we.DATABASE_URL;
for (const [database, name] of [[se.DATABASE_URL, '/speakingwise'], [writingUrl, '/writewise_ui_development']]) { const url = new URL(database); assert(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname === name); }
const s = new SpeakingClient({ datasources: { db: { url: se.DATABASE_URL } } }), pool = new Pool({ connectionString: writingUrl }), w = new WritingClient({ adapter: new PrismaPg(pool) });
const tag = `results-lang-${Date.now()}`, users = [], classes = [], exams = [], screens = [], errors = [], out = path.join(root, '_codex_artifacts/results-languages'), review = require('./fresh-review-paths.cjs').output; fs.mkdirSync(out, { recursive: true });
let browser, page, wt, wc, ws, wx, wo;
async function call(platform, route, token, method = 'GET', body, status = 200) {
  const response = await fetch(`http://127.0.0.1:${platform === 's' ? 3002 : 3000}/api${route}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (response.status !== status) throw new Error(`${platform} ${method} ${route}: ${response.status}, expected ${status}: ${await response.text()}`);
  return response.headers.get('content-type')?.includes('json') ? response.json() : response.text();
}
async function capture(id, title) {
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group: '成績篩選與回饋語言', brandVersion: 'outwise-sections-v1', url: page.url(), note: '臨時驗收班級與帳號，分數及回饋是明示的 UI fixture。API 篩選、CSV、設定保存及場次快照為實際操作，未使用正式 AI。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) { await page.setViewportSize(viewport); await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('main')?.scrollTo(0, 0); }); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(review, file), fullPage: true }); screen.images[variant] = file; }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function newPage() { const p = await browser.newPage(); p.on('pageerror', error => errors.push(error.message)); return p; }
async function main() {
  const hash = await bcrypt.hash('Results123!', 4);
  for (const role of ['TEACHER', 'TEACHER', 'STUDENT', 'STUDENT']) users.push(await s.user.create({ data: { role, email: `${tag}-${users.length}@example.com`, name: `篩選驗收 ${role} ${users.length}`, passwordHash: hash } }));
  for (let index = 0; index < 2; index++) classes.push(await s.speakingClass.create({ data: { name: `篩選驗收班 ${index + 1}`, teacherId: users[index].id, members: { create: [{ userId: users[2].id }, ...(index === 0 ? [{ userId: users[3].id }] : [])] } } }));
  for (let index = 0; index < 3; index++) exams.push(await s.exam.create({ data: { name: `篩選驗收試卷 ${index + 1}`, type: 'TOEIC', tasks: { create: { title: `篩選驗收題 ${index + 1}`, taskType: 'READ_ALOUD', prompt: 'Read aloud.', content: { text: 'UI FIXTURE: A quiet library.' }, timing: { answerSec: 30 }, order: 1 } } }, include: { tasks: true } }));
  const session = await s.examSession.create({ data: { userId: users[2].id, examId: exams[0].id, classId: classes[0].id, mode: 'EXAM', status: 'SUBMITTED', submittedAt: new Date(), startedAt: new Date('2026-11-19T01:00:00Z') } });
  const createAttempt = (examIndex, classId, userId, startedAt, mode = 'PRACTICE', sessionId, questionIndex = 0) => s.attempt.create({ data: { userId, taskId: exams[examIndex].tasks[0].id, classId, startedAt: new Date(startedAt), submittedAt: new Date(startedAt), mode, sessionId, questionIndex, status: 'FAILED', recordings: { create: { objectKey: 'pending', mimeType: 'audio/wav', sizeBytes: 0, durationMs: 0, status: 'FAILED', error: 'UI_FIXTURE_NO_AUDIO' } } } });
  const own = [];
  own.push(await createAttempt(0, classes[0].id, users[2].id, '2026-11-18T16:00:00Z', 'EXAM', session.id));
  own.push(await createAttempt(0, classes[0].id, users[2].id, '2026-11-19T15:59:59Z', 'EXAM', session.id, 1));
  own.push(await createAttempt(1, classes[0].id, users[2].id, '2026-11-19T05:00:00Z'));
  own.push(await createAttempt(0, classes[0].id, users[2].id, '2026-11-18T15:59:59Z'));
  own.push(await createAttempt(0, null, users[3].id, '2026-11-19T05:00:00Z'));
  const foreign = await createAttempt(2, classes[1].id, users[2].id, '2026-11-19T05:00:00Z');
  await createAttempt(2, null, users[2].id, '2026-11-19T05:00:00Z');
  const tokens = await Promise.all(users.map(async user => (await call('s', '/auth/login', null, 'POST', { email: user.email, password: 'Results123!' })).accessToken));
  const route = `/teaching/classes/${classes[0].id}`;
  const all = await call('s', route + '/results', tokens[0]); assert.equal(all.total, 5); assert(!all.items.some(row => row.id === foreign.id));
  const filters = new URLSearchParams({ from: '2026-11-19', to: '2026-11-19', examId: exams[0].id, userId: users[2].id, mode: 'EXAM', runId: session.id }).toString();
  const filtered = await call('s', route + '/results?' + filters, tokens[0]); assert.equal(filtered.total, 2); assert.deepEqual(new Set(filtered.items.map(row => row.id)), new Set(own.slice(0, 2).map(row => row.id)));
  const csv = await call('s', route + '/export?' + filters, tokens[0]); assert.equal(csv.trim().split('\r\n').length, 3); assert(!csv.includes(exams[2].tasks[0].title));
  const options = await call('s', route + '/result-options?' + filters, tokens[0]); assert.equal(options.exams.length, 2); assert.equal(options.students.length, 2); assert.deepEqual(options.runs.map(run => run.id), [session.id]);
  for (const suffix of ['/results', '/export', '/result-options']) await call('s', route + suffix, tokens[1], 'GET', null, 404);
  for (const suffix of ['/results', '/export', '/result-options']) await call('s', route + suffix + '?from=2026-02-30', tokens[0], 'GET', null, 400);
  assert.equal((await call('s', route + '/results?runId=' + foreign.id, tokens[0])).total, 0);
  browser = await chromium.launch({ channel: 'chrome', headless: true }); page = await newPage(); await page.goto(base + '/speaking/login'); await page.locator('#speaking-email').fill(users[0].email); await page.locator('#speaking-password').fill('Results123!'); await page.locator('form button[type=submit]').click(); await page.waitForURL('**/speaking/');
  await page.goto(base + '/speaking/teaching?class=' + classes[0].id); await expect(page.getByRole('list', { name: '班級成績', exact: true }).locator(':scope > li')).toHaveCount(5);
  await page.getByLabel('作答開始日期', { exact: true }).fill('2026-11-19'); await page.getByLabel('作答結束日期', { exact: true }).fill('2026-11-19'); await page.getByRole('group', { name: '成績篩選', exact: true }).getByRole('combobox', { name: '試卷', exact: true }).selectOption(exams[0].id); await page.getByRole('group', { name: '成績篩選', exact: true }).getByRole('combobox', { name: '學生', exact: true }).selectOption(users[2].id); await page.getByRole('group', { name: '成績篩選', exact: true }).getByRole('combobox', { name: '作答模式', exact: true }).selectOption('EXAM'); await page.getByRole('group', { name: '成績篩選', exact: true }).getByRole('combobox', { name: '作答場次', exact: true }).selectOption(session.id);
  await expect(page.getByRole('list', { name: '班級成績', exact: true }).locator(':scope > li')).toHaveCount(2); await capture('197-speaking-result-filters', '口說教師成績：試卷、學生、台北日期及場次篩選');
  await page.reload(); await expect(page.getByRole('group', { name: '成績篩選', exact: true }).getByRole('combobox', { name: '作答場次', exact: true })).toHaveValue(session.id);
  const resultList = page.getByRole('list', { name: '班級成績', exact: true });
  await resultList.getByRole('button', { name: /^更多操作/ }).first().click();
  const viewExam = resultList.getByRole('button', { name: '查看考卷', exact: true });
  if (await viewExam.isVisible()) {
    await viewExam.click();
    await resultList.locator('ol button[id^="attempt-"]').first().click();
  }
  await resultList.getByRole('button', { name: '查看細節', exact: true }).click(); await expect(page).toHaveURL(/attempt=/); await capture('198-speaking-result-context', '成績詳情保留篩選來源與作答場次');
  await page.getByRole('button', { name: '返回', exact: true }).click(); await expect(page).not.toHaveURL(/attempt=/); await expect(page.getByRole('group', { name: '成績篩選', exact: true }).getByRole('combobox', { name: '作答場次', exact: true })).toHaveValue(session.id);
  const downloaded = page.waitForEvent('download'); await page.getByRole('button', { name: '下載班級成績 CSV', exact: true }).click(); assert.equal(fs.readFileSync(await (await downloaded).path(), 'utf8').trim().split('\r\n').length, 3);
  await page.getByLabel('作答開始日期', { exact: true }).fill('2026-11-20'); await page.getByLabel('作答結束日期', { exact: true }).fill('2026-11-20'); await expect(page.getByRole('list', { name: '班級成績', exact: true }).locator(':scope > li')).toHaveCount(0); await capture('199-speaking-result-empty', '成績篩選無結果：可清除條件，不顯示假分數');
  await page.getByRole('button', { name: '清除篩選', exact: true }).click(); await expect(page.getByRole('list', { name: '班級成績', exact: true }).locator(':scope > li')).toHaveCount(5);
  wt = await w.teacher.create({ data: { email: `${tag}@example.com`, name: '語言驗收管理員', role: 'admin', passwordHash: hash } }); wc = await w.class.create({ data: { name: '回饋語言驗收班', createdBy: wt.id, teachers: { create: { teacherId: wt.id } } } });
  ws = await w.student.create({ data: { studentId: tag, accountKey: tag, name: 'UI fixture 語言驗收學生', passwordHash: hash, classes: { create: { classId: wc.id } } } });
  const settings = { revisionLimit: 1, scoreLimit: 1, revisionPrompts: ['', '', ''], revisionTopics: ['both', 'both', 'both'], scorePrompt: '', feedbackLanguage: 'en-zh' };
  wx = await w.exam.create({ data: { title: 'UI fixture 回饋語言驗收卷', createdBy: wt.id, kind: 'practice', maxRuns: 5, status: 'published', timeLimit: 30, startTime: new Date(Date.now() - 60000), endTime: new Date(Date.now() + 86400000), aiSettings: settings, examClasses: { create: { classId: wc.id } }, questions: { create: { type: 'essay_writing', content: 'Describe a quiet place.', answer: 'Private teacher reference.', orderNum: 1 } } }, include: { questions: true } });
  const admin = (await call('w', '/auth/login', null, 'POST', { email: wt.email, password: 'Results123!' }, 201)).accessToken;
  const student = (await call('w', '/auth/student/verify', null, 'POST', { studentId: ws.studentId, password: 'Results123!' }, 201)).accessToken;
  page = await newPage(); await page.goto(base + '/teacher/login'); await page.locator('#teacher-email').fill(wt.email); await page.locator('#teacher-password').fill('Results123!'); await page.locator('form button[type=submit]').click(); await page.waitForURL(/\/teacher\/(overview|dashboard)$/); await page.goto(base + '/teacher/exams'); await page.getByRole('row').filter({ hasText: wx.title }).locator('.action-menu__trigger').click(); await page.getByRole('button', { name: '設定', exact: true }).click();
  assert.equal(await page.locator('#ai-feedback-language option').count(), 6); await page.locator('#ai-feedback-language').selectOption('vi'); await capture('200-writing-feedback-language', '寫作 AI 回饋設定：學生偏好與五種教師指定語言'); await page.getByRole('button', { name: '儲存變更', exact: true }).click(); await expect(page.locator('#ai-feedback-language')).not.toBeVisible(); assert.equal((await w.exam.findUniqueOrThrow({ where: { id: wx.id } })).aiSettings.feedbackLanguage, 'vi');
  const values = { en: 'EN: UI FIXTURE: Add a supporting reason.', vi: 'VI: DỮ LIỆU KIỂM TRA GIAO DIỆN: Hãy bổ sung lý do.', 'zh-TW': 'ZH: 介面驗收資料：請補充支持論點的理由。', 'en-zh': 'EN: UI FIXTURE: Add a reason.\nZH: 介面驗收資料：請補充理由。', 'en-vi': 'EN: UI FIXTURE: Add a reason.\nVI: DỮ LIỆU KIỂM TRA: Hãy bổ sung lý do.' };
  page = await newPage(); await page.goto(base + '/student/login'); await page.locator('#student-id').fill(ws.studentId); await page.locator('#student-password').fill('Results123!'); await page.locator('form button[type=submit]').click(); await page.getByRole('button', { name: '確認進入考試', exact: true }).click(); await page.waitForURL('**/student/exams');
  let index = 0; const writingRuns = [];
  for (const language of ['en', 'vi', 'zh-TW', 'en-zh', 'en-vi']) {
    await call('w', `/exams/${wx.id}`, admin, 'PUT', { aiSettings: { ...settings, feedbackLanguage: language } });
    const run = await call('w', `/exams/${wx.id}/runs`, student, 'POST', { requestId: randomUUID(), classId: wc.id }, 201); assert.equal(run.session.aiSettingsSnapshot.feedbackLanguage, language); writingRuns.push(run.session);
    await w.examSession.update({ where: { id: run.session.id }, data: { status: 'graded', submittedAt: new Date(), answers: { create: { questionId: wx.questions[0].id, content: 'UI FIXTURE: The library is a quiet place.', aiScore: 80, aiFeedback: values[language], aiModel: 'ui-fixture', writingScore: 4 } } } });
    await call('w', `/exams/${wx.id}`, admin, 'PUT', { aiSettings: { ...settings, feedbackLanguage: 'en-zh' } }); assert.equal((await w.examSession.findUniqueOrThrow({ where: { id: run.session.id } })).aiSettingsSnapshot.feedbackLanguage, language);
    await page.goto(base + `/student/result/${wx.id}?sessionId=${run.session.id}`); for (const line of values[language].split('\n')) await expect(page.getByText(line, { exact: false })).toBeVisible();
    if (index < 3) await capture(`${201 + index}-writing-single-${language}`, `寫作回饋：${language}，獨立於介面語言與後改設定`);
    index++;
  }
  const versionSession = writingRuns[0].id, questionId = wx.questions[0].id;
  const beforeText = 'UI FIXTURE: I likes tea.\n\nA quiet library helps me study.\n\nAnother unchanged paragraph.';
  const afterText = 'Another unchanged paragraph.\n\nA quiet library helps me study.\n\nUI FIXTURE: I like tea and books.';
  const firstSnapshot = await w.writingSnapshot.create({ data: { sessionId: versionSession, questionId, content: beforeText, snapshotType: 'initial', capturedAt: new Date('2026-11-18T00:00:00Z') } });
  await w.writingSnapshot.createMany({ data: Array.from({ length: 55 }, (_, i) => ({ sessionId: versionSession, questionId, content: `UI FIXTURE: saved draft ${i}.`, snapshotType: 'saved', capturedAt: new Date('2026-11-19T01:00:00Z') })) });
  const revisedSnapshot = await w.writingSnapshot.create({ data: { sessionId: versionSession, questionId, content: afterText, snapshotType: 'saved', capturedAt: new Date('2026-11-19T02:00:00Z') } });
  const longSnapshot = await w.writingSnapshot.create({ data: { sessionId: versionSession, questionId, content: 'UI FIXTURE: ' + 'long paragraph '.repeat(3000), snapshotType: 'saved', capturedAt: new Date('2026-11-19T03:00:00Z') } });
  await w.aiRevisionAttempt.create({ data: { sessionId: versionSession, questionId, requestId: randomUUID(), round: 1, inputContent: beforeText, promptSnapshot: 'PRIVATE TEACHER PROMPT MUST NOT LEAK', status: 'succeeded', feedback: 'UI FIXTURE: Check the verb.', model: 'ui-fixture' } });
  const versionRoute = `/writing/sessions/${versionSession}/questions/${questionId}/versions`;
  const versionKeys = new Set(); let cursor;
  do { const history = await call('w', versionRoute + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), admin); assert(!JSON.stringify(history).includes('PRIVATE TEACHER PROMPT')); for (const item of history.items) { assert(!versionKeys.has(item.key)); versionKeys.add(item.key); } cursor = history.nextCursor; } while (cursor);
  assert.equal(versionKeys.size, 59 + await w.writingSnapshot.count({ where: { sessionId: versionSession, questionId, serverRecorded: true } })); await call('w', versionRoute, student, 'GET', null, 403); await call('w', versionRoute + '?cursor=bad', admin, 'GET', null, 400);
  wo = await w.teacher.create({ data: { email: `${tag}-outsider@example.com`, name: '非本班教師驗收', role: 'teacher', passwordHash: hash } });
  const outsider = (await call('w', '/auth/login', null, 'POST', { email: wo.email, password: 'Results123!' }, 201)).accessToken; await call('w', versionRoute, outsider, 'GET', null, 403);
  page = await newPage(); await page.goto(base + '/teacher/login'); await page.locator('#teacher-email').fill(wt.email); await page.locator('#teacher-password').fill('Results123!'); await page.locator('form button[type=submit]').click(); await page.waitForURL(/\/teacher\/(overview|dashboard)$/);
  await page.goto(base + `/teacher/result/${ws.id}?examId=${wx.id}&sessionId=${versionSession}`); await page.getByText('保存版次與前後稿比對', { exact: true }).click(); await expect(page.getByRole('button', { name: '載入較早版次', exact: true })).toBeVisible(); await page.getByRole('button', { name: '載入較早版次', exact: true }).click();
  await page.getByRole('combobox', { name: '比對前稿', exact: true }).selectOption(`snapshot:${firstSnapshot.id}`); await page.getByRole('combobox', { name: '比對後稿', exact: true }).selectOption(`snapshot:${revisedSnapshot.id}`); await expect(page.locator('.writing-version-diff ins')).not.toHaveCount(0); await expect(page.locator('.writing-version-diff del')).not.toHaveCount(0); await capture('204-writing-version-word-diff', '教師選擇保存版次：逐詞增刪、原稿與後稿全文');
  await page.getByRole('combobox', { name: '比對層級', exact: true }).selectOption('paragraph'); await expect(page.getByText('相同段落的順序調整', { exact: true })).toBeVisible(); await capture('205-writing-version-paragraph-move', '段落比對與順序調整：不把修改當成文法錯誤');
  const draftDownload = page.waitForEvent('download'); await page.locator('.writing-version-grid section').first().getByRole('button', { name: '下載此稿 TXT', exact: true }).click(); assert.equal(fs.readFileSync(await (await draftDownload).path(), 'utf8'), beforeText);
  await page.getByRole('combobox', { name: '比對層級', exact: true }).selectOption('word'); await page.getByRole('combobox', { name: '比對後稿', exact: true }).selectOption(`snapshot:${longSnapshot.id}`); await expect(page.getByText('文字較長，已停止細部比對。可改用段落模式；兩稿全文及下載仍保留。', { exact: true })).toBeVisible(); await capture('206-writing-version-long-text', '長稿比對保護：全文與下載保留，不捏造修改比例');
  assert.equal((await w.writingSnapshot.findUniqueOrThrow({ where: { id: firstSnapshot.id } })).content, beforeText);
  assert.deepEqual(errors, []);
  const manifestFile = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(manifestFile)), ids = new Set(screens.map(screen => screen.id)); manifest.screens = [...manifest.screens.filter(screen => !ids.has(screen.id)), ...screens]; manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  const report = { passed: true, states: screens.length, screenshots: screens.length * 2, checks: ['Class scope intersects dates, student, assessment, mode and run; shared-student and ambiguous historical records do not leak', 'Taipei date boundaries; invalid dates rejected; CSV and run options match the authorized results', 'Browser filter changes, reload, detail return, real CSV download, empty state and clear filters', 'Writing admin saves five language modes through actual UI/API; each new run freezes its language', 'Chinese/English/Vietnamese monolingual and both bilingual results remain visible, without a live model', 'Version cursor pagination, private prompt exclusion, cross-teacher rejection, draft selection, word/paragraph changes, long-text limits and exact TXT download', 'Desktop/mobile overflow and page errors checked'] }; fs.writeFileSync(path.join(out, 'browser.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
}
main().catch(async error => { console.error(error, { browserErrors: errors }); await page?.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => {
  await browser?.close(); await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(s, exams.map(row=>row.id)); await require('./test-fixture-cleanup.cjs').deleteWritingFixtures(w, [wx?.id].filter(Boolean)); const userIds = users.map(user => user.id); await s.attempt.deleteMany({ where: { userId: { in: userIds } } }); await s.examSession.deleteMany({ where: { userId: { in: userIds } } }); await s.speakingClass.deleteMany({ where: { id: { in: classes.map(row => row.id) } } }); await s.exam.deleteMany({ where: { id: { in: exams.map(row => row.id) } } }); await s.user.deleteMany({ where: { id: { in: userIds } } });
  if (wx) await w.exam.deleteMany({ where: { id: wx.id } }); if (ws) await w.student.delete({ where: { id: ws.id } }); if (wc) await w.class.delete({ where: { id: wc.id } }); if (wo) await w.teacher.delete({ where: { id: wo.id } }); if (wt) await w.teacher.delete({ where: { id: wt.id } }); await s.$disconnect(); await w.$disconnect(); await pool.end();
});
