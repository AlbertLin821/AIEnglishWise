const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), { randomUUID } = require('node:crypto');
const { chromium, expect } = require('../client/node_modules/@playwright/test');
const { PrismaClient: WritingClient } = require('../server/node_modules/@prisma/client');
const { PrismaPg } = require('../server/node_modules/@prisma/adapter-pg');
const { Pool } = require('../server/node_modules/pg');
const { PrismaClient: SpeakingClient } = require('../speaking/apps/api/node_modules/@prisma/client');
const dotenv = require('../server/node_modules/dotenv'), bcrypt = require('../speaking/apps/api/node_modules/bcryptjs');
const root = path.resolve(__dirname, '..'), base = 'http://127.0.0.1:5196';
const we = dotenv.parse(fs.readFileSync(path.join(root, 'server/.env'))), se = dotenv.parse(fs.readFileSync(path.join(root, 'speaking/.env')));
for (const [value, name] of [[we.DB_URL || we.DATABASE_URL, '/writewise_ui_development'], [se.DATABASE_URL, '/speakingwise']]) { const u = new URL(value); assert(['localhost', '127.0.0.1'].includes(u.hostname) && u.pathname === name); }
const pool = new Pool({ connectionString: we.DB_URL || we.DATABASE_URL });
const w = new WritingClient({ adapter: new PrismaPg(pool) }), s = new SpeakingClient({ datasources: { db: { url: se.DATABASE_URL } } });
const out = path.join(root, '_codex_artifacts/platform-provisioning'), review = require('./fresh-review-paths.cjs').output; fs.mkdirSync(out, { recursive: true });
const tag = `provision-${Date.now()}`, checks = [], screens = [], errors = [];
let browser, context, page, classroom;
async function capture(id, title) {
  const screen = { ...require('./fresh-review-paths.cjs').metadata(), id, title, group: '平台資格與學生歷程', brandVersion: 'outwise-sections-v1', url: page.url(), note: '使用臨時管理員、老師及學生帳號驗收。刪除流程只操作本批建立的測試學生。', images: {} };
  for (const [variant, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) { await page.setViewportSize(viewport); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); const file = `screens/${id}-${variant}.png`; await page.screenshot({ path: path.join(review, file), fullPage: true }); screen.images[variant] = file; }
  await page.setViewportSize({ width: 1440, height: 1000 }); screen.visibleText = await page.locator('body').innerText(); screens.push(screen);
}
async function call(platform, endpoint, token, body, status = 201) {
  const response = await fetch(`${platform === 's' ? base + '/speaking' : 'http://127.0.0.1:3000'}/api${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  assert.equal(response.status, status, `${platform} ${endpoint}: ${await response.clone().text()}`); return response.status === 204 ? null : response.json();
}
async function main() {
  const passwordHash = await bcrypt.hash('Provision123!', 4);
  const admin = await w.teacher.create({ data: { email: `${tag}-admin@example.com`, name: '平台驗收管理員', role: 'admin', passwordHash } });
  const sa = await s.user.create({ data: { email: admin.email, name: admin.name, role: 'ADMIN', passwordHash } });
  browser = await chromium.launch({ channel: 'chrome', headless: true }); context = await browser.newContext(); page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/teacher/login`); await page.locator('#teacher-email').fill(admin.email); await page.locator('#teacher-password').fill('Provision123!'); await page.locator('form button[type=submit]').click(); await page.waitForURL(/\/teacher\/(overview|dashboard)$/);
  await page.goto(`${base}/teacher/teachers`);
  const form = page.getByRole('region', { name: '開通老師平台資格' });
  await form.getByLabel('老師姓名').fill('平台驗收老師'); await form.getByLabel('Email 帳號').fill(`${tag}-teacher@example.com`); await form.getByLabel('初始密碼').fill('Provision123!'); await form.getByLabel('Speaking 口說').check();
  await form.getByRole('button', { name: '建立選取的平台帳號' }).click();
  await expect(form.getByRole('status')).toContainText('請先在口說端登入管理員');
  assert.equal(await w.teacher.count({ where: { email: `${tag}-teacher@example.com` } }), 0);
  checks.push('Writing login alone cannot provision Speaking; failed preflight creates no account');
  const oral = await context.newPage(); await oral.goto(`${base}/speaking/login`); await oral.locator('#speaking-email').fill(sa.email); await oral.locator('#speaking-password').fill('Provision123!'); await oral.locator('form button[type=submit]').click(); await oral.waitForURL('**/speaking/'); await oral.close();
  await form.getByRole('button', { name: '檢查口說管理員登入' }).click(); await expect(form.getByRole('status')).toHaveText('口說管理員已驗證');
  let failOnce = true;
  await page.route('**/speaking/api/account-security/accounts', async route => { if (failOnce) { failOnce = false; return route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"temporary test failure"}' }); } return route.continue(); });
  await form.getByRole('button', { name: '建立選取的平台帳號' }).click();
  await expect(form.locator('li').filter({ hasText: 'Writing' })).toContainText('已建立'); await expect(form.locator('li').filter({ hasText: 'Speaking' })).toContainText('未完成');
  await capture('154-platform-provision-partial', '管理員開通兩平台：部分成功可重試');
  await expect(form.getByLabel('Email 帳號')).toBeDisabled();
  await form.getByRole('button', { name: '重試未完成的平台' }).click(); await expect(form.locator('li').filter({ hasText: 'Speaking' })).toContainText('已建立');
  assert.equal(await w.teacher.count({ where: { email: `${tag}-teacher@example.com` } }), 1); assert.equal(await s.user.count({ where: { email: `${tag}-teacher@example.com` } }), 1);
  await capture('155-platform-provision-success', '管理員開通兩平台：獨立帳號建立完成');
  checks.push('Partial results remain explicit; retry creates only the missing account and locks the acknowledged payload');
  const wa = await call('w', '/auth/login', null, { email: admin.email, password: 'Provision123!' });
  const key = randomUUID(), body = { email: `${tag}-retry@example.com`, name: 'Retry teacher', role: 'teacher', password: 'Provision123!', provisionRequestId: key };
  const responses = await Promise.all([1, 2].map(() => call('w', '/teachers', wa.accessToken, body))); assert.equal(responses[0].id, responses[1].id);
  await call('w', '/teachers', wa.accessToken, { ...body, name: 'Changed name' }, 409);
  await call('w', '/teachers', wa.accessToken, { ...body, email: `${tag}-viewer@example.com`, role: 'viewer', provisionRequestId: randomUUID() }, 400);
  checks.push('Writing concurrent provisioning is idempotent; changed payload and legacy viewer creation are rejected');
  const teacher = await s.user.findUniqueOrThrow({ where: { email: `${tag}-teacher@example.com` } });
  const student = await s.user.create({ data: { email: `${tag}-student@example.com`, accountEmail: `${tag}-student@example.com`, name: '刪除驗收學生', role: 'STUDENT', passwordHash } });
  classroom = await s.speakingClass.create({ data: { teacherId: teacher.id, name: '學生歷程驗收班', members: { create: { userId: student.id } } } });
  await page.goto(`${base}/speaking/teaching?class=${classroom.id}`);
  const remove = page.getByRole('button', { name: '永久刪除學生帳號', exact: true }); await remove.click();
  let dialog = page.getByRole('dialog'); await expect(dialog).toContainText('刪除驗收學生'); await expect(dialog.getByRole('button').first()).toHaveText('取消'); await capture('156-student-delete-first', '永久刪除學生：第一次確認');
  await dialog.getByRole('button', { name: '刪除', exact: true }).click(); await expect(dialog).toContainText('刪除之後將無法復原'); await expect(dialog.getByRole('button').first()).toHaveText('刪除'); await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeFocused(); await capture('157-student-delete-final', '永久刪除學生：第二次確認及歷程說明');
  await dialog.getByRole('button', { name: '刪除', exact: true }).click(); await expect(dialog).not.toBeVisible(); await expect(page.getByText('已刪除', { exact: true })).toBeVisible(); await capture('158-student-deleted-history', '永久刪除後保留學生歷史身分');
  assert.ok((await s.user.findUniqueOrThrow({ where: { id: student.id } })).deletedAt);
  checks.push('Browser deletion requires two confirmations, reverses button placement and initially focuses Cancel');
  assert.deepEqual(errors, []);
  const file = path.join(review, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(file)), ids = new Set(screens.map(item => item.id)); manifest.screens = [...manifest.screens.filter(item => !ids.has(item.id)), ...screens]; manifest.generatedAt = new Date().toISOString(); fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  const report = { passed: true, checks, states: screens.length, screenshots: screens.length * 2 }; fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
}
main().catch(async error => { console.error(error); await page?.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => {
  await browser?.close();
  if (classroom) await s.speakingClass.delete({ where: { id: classroom.id } });
  await s.user.deleteMany({ where: { OR: [{ email: { startsWith: tag } }, { archivedEmail: { startsWith: tag } }] } });
  await w.teacher.deleteMany({ where: { email: { startsWith: tag } } }); await s.$disconnect(); await w.$disconnect(); await pool.end();
});
