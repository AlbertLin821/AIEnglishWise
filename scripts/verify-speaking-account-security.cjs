const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient } = require('../speaking/apps/api/node_modules/@prisma/client');
const bcrypt = require('../speaking/apps/api/node_modules/bcryptjs');
const dotenv = require('../server/node_modules/dotenv');
const environment = dotenv.parse(fs.readFileSync(path.resolve(__dirname, '../speaking/.env'), 'utf8'));
const database = environment.DATABASE_URL;
const databaseUrl = new URL(database);
if (!['localhost', '127.0.0.1'].includes(databaseUrl.hostname) || databaseUrl.pathname !== '/speakingwise') throw new Error('Only the local speakingwise development database is allowed');
const db = new PrismaClient({ datasources: { db: { url: database } } });
const base = 'http://127.0.0.1:5196';
const review = require('./fresh-review-paths.cjs').output;
const output = path.resolve(__dirname, '../_codex_artifacts/speaking-account-security');
fs.mkdirSync(output, { recursive: true });
const userIds = [], classIds = [], examIds = [], screens = [], checks = [], errors = [];
const tag = `oral-security-${Date.now()}`;
let browser;

async function capture(page, id, title, group = '口說帳號安全', note = '') {
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group, url: page.url().split('?')[0], note: `${note} 本批使用臨時驗收資料，驗收後清除；分數為固定測試資料。`.trim(), images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const file = `screens/${id}-${variant}.png`;
    await page.screenshot({ path: path.join(review, file), fullPage: true });
    screen.images[variant] = file;
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}

async function signIn(page, email, password) {
  await page.goto(`${base}/speaking/login`);
  await page.locator('header select').selectOption('zh-TW');
  await page.locator('#speaking-email').fill(email);
  await page.locator('#speaking-password').fill(password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(url => ['/speaking/', '/speaking/account-security'].includes(url.pathname));
}

async function main() {
  const admin = await db.user.create({ data: { email: `${tag}-admin@example.com`, name: '口說驗收管理員', role: 'ADMIN', passwordHash: await bcrypt.hash('PreviewAdmin123!', 4) } }); userIds.push(admin.id);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  async function newPage() { const page = await browser.newPage(); page.on('pageerror', error => errors.push(error.message)); return page; }
  const publicPage = await newPage();
  await publicPage.goto(`${base}/speaking/login`);
  await expect(publicPage.getByText('帳號由管理員或所屬老師建立，請向授課老師取得登入資料。')).toBeVisible();
  await capture(publicPage, '01-speaking-login', '口說登入（由授權端建立帳號）', '入口');
  assert.equal(await publicPage.getByRole('button', { name: '註冊', exact: true }).count(), 0);
  await publicPage.getByRole('link', { name: '忘記密碼？' }).click();
  await capture(publicPage, '02-speaking-register', '口說忘記密碼（取代公開註冊）', '入口', '原公開註冊已移除，此畫面以重設申請取代。');
  await publicPage.locator('#recovery-email').fill('locale-check@example.com');
  for (const locale of ['en', 'vi', 'zh-TW']) {
    await publicPage.locator('header select').selectOption(locale);
    await expect(publicPage.locator('h1')).toHaveText(locale === 'en' ? 'Reset password' : locale === 'vi' ? 'Đặt lại mật khẩu' : '重設密碼');
    await expect(publicPage.locator('#recovery-email')).toHaveValue('locale-check@example.com');
  }
  await publicPage.locator('#recovery-kind').selectOption('staff');
  await publicPage.locator('#recovery-email').fill(`${tag}-absent@example.com`);
  await publicPage.getByRole('button', { name: '寄送驗證碼', exact: true }).click();
  await expect(publicPage.locator('#recovery-code')).toBeVisible();
  await capture(publicPage, '118-speaking-staff-recovery', '口說教師／管理員驗證碼重設', '口說帳號安全', '以不存在的驗收信箱展示表單，不代表實際寄出郵件。');
  checks.push('Public registration removed; student/staff recovery forms and three UI languages work');

  const adminPage = await newPage(); await signIn(adminPage, admin.email, 'PreviewAdmin123!');
  await adminPage.goto(`${base}/speaking/account-security`);
  await adminPage.locator('#new-account-role').selectOption('TEACHER');
  const teacherEmail = `${tag}-teacher@example.com`;
  await adminPage.locator('#new-account-email').fill(teacherEmail);
  await adminPage.locator('#new-account-name').fill('口說驗收老師');
  await adminPage.locator('#new-account-password').fill('PreviewTeacher123!');
  await adminPage.getByRole('button', { name: '建立口說帳號', exact: true }).click();
  await expect(adminPage.getByText('帳號已建立。', { exact: true })).toBeVisible();
  const teacher = await db.user.findUniqueOrThrow({ where: { email: teacherEmail } }); userIds.push(teacher.id);
  await capture(adminPage, '120-speaking-admin-accounts', '口說管理員建立老師帳號');
  const teacherPage = await newPage(); await signIn(teacherPage, teacherEmail, 'PreviewTeacher123!');
  await teacherPage.goto(`${base}/speaking/account-security`);
  await expect(teacherPage.getByText('尚無可管理的班級，請聯絡管理員指派。', { exact: true })).toBeVisible();
  await expect(teacherPage.getByRole('button', { name: '建立口說帳號', exact: true })).toBeDisabled();
  await capture(teacherPage, '127-speaking-teacher-unassigned', '口說老師尚未指派班級');
  await adminPage.goto(`${base}/speaking/teaching`);
  const classForm = adminPage.locator('form').filter({ has: adminPage.locator('#class-teacher-email') });
  await classForm.getByRole('textbox').first().fill('口說帳號流程驗收班');
  await classForm.locator('#class-teacher-email').fill(teacherEmail);
  await classForm.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(adminPage.getByText('已儲存', { exact: true })).toBeVisible();
  const classroom = await db.speakingClass.findFirstOrThrow({ where: { teacherId: teacher.id } }); classIds.push(classroom.id);
  await teacherPage.goto(`${base}/speaking/account-security`);
  assert.equal(await teacherPage.locator('#new-account-role').count(), 0);
  const studentEmail = `${tag}-student@example.com`;
  await teacherPage.locator('#new-account-email').fill(studentEmail);
  await teacherPage.locator('#new-account-name').fill('口說驗收學生');
  await teacherPage.locator('#new-account-class').selectOption(classroom.id);
  await teacherPage.getByRole('button', { name: '建立口說帳號', exact: true }).click();
  await expect(teacherPage.getByText('帳號已建立。', { exact: true })).toBeVisible();
  const student = await db.user.findUniqueOrThrow({ where: { email: studentEmail } }); userIds.push(student.id);
  checks.push('Administrator created a teacher and assigned a class; teacher created a student through real UI');

  const studentPage = await newPage(); await signIn(studentPage, studentEmail, 'Aa12345!');
  await studentPage.goto(`${base}/speaking/account-security`);
  await expect(studentPage.getByRole('heading', { name: '建立口說帳號' })).toHaveCount(0);
  await capture(studentPage, '121-speaking-student-password', '口說學生登入後修改密碼');
  await studentPage.locator('#security-current').fill('Aa12345!');
  await studentPage.locator('#security-next').fill('ChangedStudent123!');
  await studentPage.locator('#security-confirm').fill('MismatchStudent123!');
  await studentPage.getByRole('button', { name: '儲存新密碼', exact: true }).click();
  await expect(studentPage.getByRole('alert')).toHaveText('兩次輸入的新密碼不一致。');
  await studentPage.locator('#security-confirm').fill('ChangedStudent123!');
  await studentPage.getByRole('button', { name: '儲存新密碼', exact: true }).click();
  await studentPage.waitForURL(/\/speaking\/login/);
  await signIn(studentPage, studentEmail, 'ChangedStudent123!');
  await studentPage.goto(`${base}/speaking/forgot-password`);
  await studentPage.locator('#recovery-email').fill(studentEmail);
  await studentPage.getByRole('button', { name: '送出重設申請', exact: true }).click();
  await expect(studentPage.locator('p[role=status]')).toContainText('申請已送交');
  await capture(studentPage, '119-speaking-student-reset-requested', '口說學生重設申請已送出');
  await teacherPage.goto(`${base}/speaking/account-security`);
  const requestRow = teacherPage.getByRole('listitem').filter({ hasText: studentEmail });
  await expect(requestRow).toBeVisible();
  await capture(teacherPage, '122-speaking-teacher-accounts', '口說老師的重設待辦與學生開通');
  await requestRow.getByRole('button', { name: '重設為預設密碼', exact: true }).click();
  await capture(teacherPage, '123-speaking-reset-confirm', '口說老師確認重設學生密碼');
  await requestRow.getByRole('button', { name: '取消', exact: true }).click();
  await requestRow.getByRole('button', { name: '重設為預設密碼', exact: true }).click();
  await requestRow.getByRole('button', { name: '重設為預設密碼', exact: true }).click();
  await expect(teacherPage.getByText('密碼已重設，請通知學生使用預設密碼登入。', { exact: true })).toBeVisible();
  await studentPage.goto(`${base}/speaking/account-security`);
  await studentPage.waitForURL(/\/speaking\/login/);
  await signIn(studentPage, studentEmail, 'Aa12345!');
  checks.push('Student changed password, requested a reset; teacher cancelled then confirmed it; old session was revoked');

  await studentPage.goto(`${base}/speaking/settings`);
  await expect(studentPage.getByRole('heading', { name: '介面語言', exact: true })).toHaveCount(0);
  await capture(studentPage, '55-speaking-settings', '口說設定（語言只保留右上切換）', '口說');
  const exam = await db.exam.create({ data: { name: '歷程保留驗收', type: 'TOEIC', tasks: { create: { taskType: 'READ_ALOUD', order: 1, title: '班級刪除歷程驗收', prompt: 'Read the sentence.', content: {}, timing: { answerSec: 30 } } } }, include: { tasks: true } }); examIds.push(exam.id);
  const attempt = await db.attempt.create({ data: { userId: student.id, taskId: exam.tasks[0].id, mode: 'PRACTICE', status: 'SCORED', recordings: { create: { objectKey: 'synthetic-review-only', mimeType: 'audio/webm', durationMs: 1000, sizeBytes: 10, status: 'UPLOADED' } }, score: { create: { overall: 77, dimensions: {}, details: {}, model: 'ui-fixture', promptVersion: 'ui-fixture' } } } });
  await teacherPage.goto(`${base}/speaking/teaching`);
  const classRow = teacherPage.getByRole('listitem').filter({ hasText: classroom.name });
  await classRow.getByRole('button', { name: '編輯', exact: true }).click();
  await teacherPage.getByRole('button', { name: '刪除班級', exact: true }).click();
  await capture(teacherPage, '124-speaking-class-delete-first', '口說班級刪除第一次確認', '口說管理');
  await teacherPage.getByRole('dialog').getByRole('button', { name: '刪除班級', exact: true }).click();
  const dialog = teacherPage.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: '刪除班級', exact: true });
  const cancel = dialog.getByRole('button', { name: '取消', exact: true });
  await expect(cancel).toBeFocused();
  assert.ok((await confirm.boundingBox()).x < (await cancel.boundingBox()).x);
  await cancel.press('Tab'); await expect(confirm).toBeFocused();
  await confirm.press('Tab'); await expect(cancel).toBeFocused();
  await capture(teacherPage, '125-speaking-class-delete-final', '口說班級刪除第二次確認', '口說管理');
  await cancel.press('Escape');
  await expect(dialog).not.toBeVisible();
  assert.equal((await db.speakingClass.findUniqueOrThrow({ where: { id: classroom.id } })).deletedAt, null);
  await teacherPage.getByRole('button', { name: '刪除班級', exact: true }).click();
  await dialog.getByRole('button', { name: '刪除班級', exact: true }).click();
  await confirm.click();
  await expect(teacherPage.getByText(`${classroom.name} (已刪除)`, { exact: true })).toBeVisible();
  await teacherPage.getByRole('listitem').filter({ hasText: classroom.name }).getByRole('button', { name: '學生與學習紀錄', exact: true }).click();
  await expect(teacherPage.getByText('77 / 100', { exact: true })).toBeVisible();
  assert.equal((await db.attempt.findUniqueOrThrow({ where: { id: attempt.id }, include: { score: true } })).score.overall, 77);
  await capture(teacherPage, '126-speaking-class-history', '口說班級刪除後仍可查看成績', '學習歷程');
  checks.push('Two-stage class deletion, left/right order, safe initial focus, keyboard trapping and Escape cancellation passed; score retained');
  assert.deepEqual(errors, []);
  checks.push('All captured desktop/mobile states have no page overflow or pageerror');
  const manifestPath = path.join(review, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const ids = new Set(screens.map(screen => screen.id));
  manifest.screens = [...manifest.screens.filter(screen => !ids.has(screen.id)), ...screens];
  manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(path.join(output, 'verification.json'), JSON.stringify({ passed: true, checks, states: screens.length, screenshots: screens.length * 2 }, null, 2), 'utf8');
  console.log(JSON.stringify({ passed: true, checks, states: screens.length, screenshots: screens.length * 2 }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await browser?.close(); await require('./test-fixture-cleanup.cjs').deleteSpeakingFixtures(db, examIds);
  await db.exam.deleteMany({ where: { id: { in: examIds } } });
  await db.studentPasswordRequest.deleteMany({ where: { userId: { in: userIds } } });
  await db.speakingClass.deleteMany({ where: { id: { in: classIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
});
