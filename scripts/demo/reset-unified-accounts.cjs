'use strict';
// 本機 Docker 專用：清空口說、寫作與帳號中心的人員與班級資料，再透過帳號中心 API 重建示範名單。
// 在 accounts-api 容器內執行（見 scripts/demo/README.md）。可以重跑，每次結果相同。
// 保留：兩邊的正式題庫與考卷（口說 classId 為 null 的考卷、寫作全部考卷），建立者改成新的示範老師。
// 刪除：作答、成績、錄音、班級、成員、所有使用者；口說班級專屬題庫一併刪除（seed-speaking-mock-exams.cjs 會重建）。
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { Pool } = require('/app/server/node_modules/pg');
const bcrypt = require('/app/speaking/apps/accounts/node_modules/bcryptjs');

const ACCOUNTS = 'http://localhost:3010/api';
const WRITING = 'http://writing-api:3000/api';
const SECRETS = process.env.RESET_SECRETS || '/tmp/local-docker-accounts.json';
const BCRYPT_COST = 12; // same as speaking/apps/accounts/src/auth/auth.service.ts

const SCHOOL = { name: '示範高中（模擬資料）', code: 'DEMO' };
const SCHOOL2 = { name: '第二示範學校', code: 'DEMO2' };
// DEMO-01..32: NAMES in seed-speaking-demo.cjs; DEMO-33..50: NEW_NAMES in seed-speaking-mock-exams.cjs.
const MOCK_NAMES = [
  '陳冠宇', '林宜庭', '黃承恩', '張詠晴', '李柏翰', '王品妤', '吳宥廷', '劉子晴',
  '蔡彥廷', '楊語彤', '許家豪', '鄭思妤', '謝俊傑', '郭芷安', '洪睿恩', '曾佳穎',
  '邱昱辰', '廖欣妍', '賴宇翔', '周雅筑', '徐晨希', '蘇允浩', '葉采潔', '莊定謙',
  '呂沛涵', '江博宇', '何筱婷', '蕭品睿', '羅若瑜', '高宸瑋', '陳奕安', '林詩涵',
  '張書瑋', '陳品潔', '黃柏睿', '李沛珊', '王昱翔', '林芷瑄', '吳承翰', '劉芸萱', '蔡宗翰',
  '楊子晴', '許睿哲', '鄭雅雯', '謝承佑', '郭芯妤', '洪子翔', '曾若晴', '邱柏宇', '廖子涵',
];
const TRIAL_NAMES = ['方柏諺', '簡郁婷', '彭冠廷', '戴詩婷', '范宇恩']; // 口說體驗班 DEMO-51..55
const DEMO2_NAMES = ['石昀蓁', '傅承睿', '盧以安', '沈家緯', '魏語晨']; // 示範二班 DEMO2-01..05
const LIN_DEMO_CLASS = '英語會話班'; // 林老師在示範高中帶的班，學生為 DEMO-46..50（同時也在模擬一班）
const WRITING_MOCK_EXAM = '寫作練習卷：科技與學習（示範）';
const SPEAKING_MOCK_CREDITS = 200;

const pad = (n) => String(n).padStart(2, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class ResetError extends Error {}
const check = (ok, message) => { if (!ok) throw new ResetError(message); };

async function http(base, method, route, token, body) {
  const response = await fetch(base + route, {
    method,
    headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  // Error bodies never echo passwords back; still keep only the code and message.
  if (!response.ok) {
    let detail = '';
    try { const data = JSON.parse(text); detail = [data.code, data.message].filter(Boolean).join(' '); } catch { detail = text.slice(0, 120); }
    throw new ResetError(`${method} ${route} ${response.status} ${detail}`);
  }
  return text ? JSON.parse(text) : null;
}

function platformUrl(name) {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = '/' + name;
  return url.href;
}

async function wipeAccounts(db) {
  const { rows } = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`);
  await db.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  return rows.length;
}

async function wipeSpeaking(db) {
  await db.query('BEGIN');
  try {
    for (const table of ['speaking_score_reviews', 'speaking_ai_requests', 'feedbacks', 'scores', 'transcripts', 'recording_chunks', 'recordings',
      'attempts', 'discussion_rounds', 'recording_runs', 'exam_session_items', 'exam_sessions', 'speaking_previews', 'speaking_baselines',
      'progress_snapshots', 'ai_usages', 'speaking_credit_uses', 'speaking_credit_grants', 'student_password_requests', 'refresh_tokens',
      'adaptive_records', 'adaptive_plans', 'exam_publications', 'class_activity_grants']) await db.query(`DELETE FROM "${table}"`);
    // Class-scoped banks go; seed-speaking-mock-exams.cjs recreates the mock exams for the new class.
    await db.query(`DELETE FROM task_assets WHERE "examId" IN (SELECT id FROM exams WHERE "classId" IS NOT NULL)`);
    const banks = await db.query(`DELETE FROM exams WHERE "classId" IS NOT NULL`);
    for (const table of ['class_members', 'class_teachers', 'speaking_classes', 'users']) await db.query(`DELETE FROM "${table}"`);
    await db.query('COMMIT');
    return banks.rowCount;
  } catch (error) { await db.query('ROLLBACK'); throw error; }
}

// Exams keep a RESTRICT link to their creator, so creators stay until the new teacher exists (finishWriting).
async function wipeWriting(db) {
  await db.query('BEGIN');
  try {
    // Server-recorded writing versions are append-only by trigger; a full local wipe lifts that guard inside this transaction only.
    await db.query('ALTER TABLE writing_snapshots DISABLE TRIGGER writing_version_guard');
    for (const table of ['writing_revision_analyses', 'ai_revision_attempts', 'ai_usage_logs', 'cheat_logs', 'writing_events', 'writing_snapshots',
      'writing_efl_trails', 'writing_activity_charges', 'practice_activity_grades', 'writing_baselines', 'answers', 'exam_session_definitions',
      'exam_sessions', 'student_password_reset_requests', 'student_classes', 'teacher_classes', 'exam_classes', 'class_activity_grants',
      'classes', 'students', 'adaptive_records', 'adaptive_plans', 'teacher_credit_holds', 'teacher_credit_grants', 'legacy_role_migrations']) await db.query(`DELETE FROM "${table}"`);
    await db.query(`DELETE FROM teachers WHERE id NOT IN (SELECT created_by FROM exams)`);
    // Creators that stay for now must not block the account center pushing the same email again.
    await db.query(`UPDATE teachers SET identity_id = NULL, email = 'retired-' || id || '@reset.invalid' WHERE identity_id IS NOT NULL OR email NOT LIKE 'retired-%'`);
    await db.query('ALTER TABLE writing_snapshots ENABLE TRIGGER writing_version_guard');
    await db.query('COMMIT');
  } catch (error) { await db.query('ROLLBACK'); throw error; }
}

async function finishWriting(db, teacherId) {
  await db.query('BEGIN');
  try {
    const exams = await db.query('UPDATE exams SET created_by = $1', [teacherId]);
    await db.query('UPDATE exam_publication_versions SET created_by = $1', [teacherId]);
    await db.query('UPDATE question_image_assets SET uploaded_by = $1', [teacherId]);
    const retired = await db.query('DELETE FROM teachers WHERE identity_id IS NULL');
    await db.query('COMMIT');
    return { exams: exams.rowCount, retired: retired.rowCount };
  } catch (error) { await db.query('ROLLBACK'); throw error; }
}

async function finishSpeaking(db, teacherId, classId) {
  const exams = await db.query(`UPDATE exams SET "createdBy" = $1::uuid WHERE "createdBy" IS NOT NULL`, [teacherId]);
  await db.query(`UPDATE task_assets SET "uploadedBy" = $1::uuid WHERE "uploadedBy" IS NOT NULL`, [teacherId]);
  await db.query(`UPDATE speaking_classes SET activity_credits = $2 WHERE id = $1::uuid`, [classId, SPEAKING_MOCK_CREDITS]);
  return exams.rowCount;
}

async function createAdmin(db, admin) {
  const id = randomUUID();
  const hash = await bcrypt.hash(admin.password, BCRYPT_COST);
  await db.query(
    `INSERT INTO identities (id, role, account, name, "passwordHash", "speakingEnabled", "writingEnabled") VALUES ($1, 'ADMIN', $2, $3, $4, true, true)`,
    [id, admin.email.toLowerCase(), admin.name, hash],
  );
  return id;
}

async function waitForSync(token, label) {
  for (let i = 0; i < 90; i++) {
    const status = await http(ACCOUNTS, 'GET', '/sync/status', token);
    if (status.pending === 0 && status.failing.length === 0) return status;
    if (i && i % 12 === 0) console.log(`  ${label}: pending ${status.pending}, failing ${status.failing.length}${status.failing[0] ? ' (' + status.failing[0].kind + ' ' + status.failing[0].platform + ': ' + String(status.failing[0].lastError).slice(0, 120) + ')' : ''}`);
    await sleep(2000);
  }
  throw new ResetError(label + ': sync did not drain in 3 minutes');
}

// The HP server compose also names its database service `postgres`, so the URL alone proves nothing.
// Only scripts/demo/reset-unified-accounts.sh sets the two AIEW_* values, after it has checked the container's
// compose project label on the host and written the three database dumps.
function assertLocalReset() {
  const reasons = [];
  if (process.env.AIEW_LOCAL_RESET !== '1') reasons.push('AIEW_LOCAL_RESET=1 is not set (use scripts/demo/reset-unified-accounts.sh)');
  if (process.env.AIEW_COMPOSE_PROJECT !== 'aienglishwise-local') reasons.push('compose project is not aienglishwise-local');
  if (process.env.NODE_ENV !== 'development') reasons.push('NODE_ENV is not development');
  if (process.env.CORS_ORIGIN !== 'http://127.0.0.1:5196') reasons.push('CORS_ORIGIN is not the local gateway http://127.0.0.1:5196');
  let db;
  try { db = new URL(process.env.DATABASE_URL); } catch { reasons.push('DATABASE_URL is missing'); }
  if (db && (db.hostname !== 'postgres' || db.pathname !== '/accounts')) reasons.push('DATABASE_URL is not postgres/accounts');
  if (reasons.length) throw new ResetError('Refusing to wipe: this is not the local Docker stack. ' + reasons.join('; '));
}

async function main() {
  assertLocalReset();
  const secrets = JSON.parse(fs.readFileSync(SECRETS, 'utf8').replace(/^﻿/, '')).accounts;
  check(secrets?.admin?.password && secrets.teacher?.password && secrets.lin?.password && secrets.studentPassword, 'Missing accounts.* in ' + SECRETS);

  const accounts = new Pool({ connectionString: process.env.DATABASE_URL });
  const speaking = new Pool({ connectionString: platformUrl('speaking') });
  const writing = new Pool({ connectionString: platformUrl('writing') });
  try {
    // 1. Wipe. The account center goes first so the sync loop has nothing left to push.
    console.log('wipe: accounts tables', await wipeAccounts(accounts));
    console.log('wipe: speaking class-scoped banks dropped', await wipeSpeaking(speaking));
    await wipeWriting(writing);
    console.log('wipe: writing done');

    // 2. First admin straight into the account center database, then everything else through its API.
    await createAdmin(accounts, secrets.admin);
    const login = async (who) => (await http(ACCOUNTS, 'POST', '/auth/login', null, { account: who.email, password: who.password })).accessToken;
    const admin = await login(secrets.admin);
    const post = (route, body) => http(ACCOUNTS, 'POST', route, admin, body);
    const put = (route, body) => http(ACCOUNTS, 'PUT', route, admin, body);

    const demo = await post('/roster/schools', { ...SCHOOL, speakingDefault: true, writingDefault: true });
    const demo2 = await post('/roster/schools', { ...SCHOOL2, speakingDefault: true, writingDefault: true });
    const staff = (who, schoolIds) => post('/staff', { name: who.name, email: who.email, password: who.password, role: 'TEACHER', speakingEnabled: true, writingEnabled: true, schoolIds });
    const teacher = await staff(secrets.teacher, [demo.id]);
    const lin = await staff(secrets.lin, [demo.id, demo2.id]);

    const makeClass = async (school, name, lead, rows, platforms) => {
      const cls = await post('/roster/classes', { schoolId: school.id, name });
      if (platforms) await http(ACCOUNTS, 'PATCH', `/roster/classes/${cls.id}/platforms`, admin, platforms);
      await put(`/roster/classes/${cls.id}/teachers/${lead.id}`, { lead: true });
      const result = await post(`/roster/classes/${cls.id}/students/import`, { rows });
      check(!result.rejected?.length, `${name}: rejected rows ${JSON.stringify(result.rejected)}`);
      console.log(`class ${name}: created ${result.created}, updated ${result.updated}`);
      return cls;
    };
    const rows = (names, from) => names.map((name, i) => ({ studentNumber: pad(from + i), name }));
    const mock = await makeClass(demo, '模擬一班', teacher, rows(MOCK_NAMES, 1));
    await makeClass(demo, '口說體驗班', teacher, rows(TRIAL_NAMES, 51), { speakingOverride: null, writingOverride: false });
    await makeClass(demo, LIN_DEMO_CLASS, lin, rows(MOCK_NAMES.slice(45), 46));
    await makeClass(demo2, '示範二班', lin, rows(DEMO2_NAMES, 1));

    // New students start with the shared default password and are asked for a new one at the first sign-in.
    // The scripts that play the students sign in on their own, so the demo students get the password from the secrets file.
    const studentHash = await bcrypt.hash(secrets.studentPassword, BCRYPT_COST);
    await accounts.query(`UPDATE identities SET "passwordHash" = $1, "mustChangePassword" = false WHERE role = 'STUDENT'`, [studentHash]);

    // 3. The admin was inserted directly, so ask for a full resync and wait for both platforms.
    await post('/sync/resync', {});
    const status = await waitForSync(admin, 'sync');

    // 4. Kept exams move to the new demo teacher; the speaking mock class gets its activity credits back.
    const staffTree = await http(ACCOUNTS, 'GET', '/staff/tree', admin);
    const all = [...staffTree.admins, ...staffTree.unassigned, ...staffTree.schools.flatMap((s) => s.teachers)];
    const t = all.find((s) => s.id === teacher.id);
    check(t?.speakingLocalId && t.writingLocalId, 'Demo teacher is not linked on both platforms');
    const { rows: [spClass] } = await speaking.query(`SELECT id FROM speaking_classes WHERE "rosterClassId" = $1::uuid`, [mock.id]);
    check(spClass, 'Speaking 模擬一班 missing');
    console.log('speaking: exams reassigned', await finishSpeaking(speaking, t.speakingLocalId, spClass.id), 'mock class credits', SPEAKING_MOCK_CREDITS);
    const done = await finishWriting(writing, Number(t.writingLocalId));
    console.log('writing: exams reassigned', done.exams, 'old creators removed', done.retired);

    // 5. The writing mock exam goes back onto the new writing 模擬一班. Writing lets only admins edit an exam with no class yet.
    const { rows: [wrClass] } = await writing.query('SELECT id FROM classes WHERE roster_class_id = $1', [mock.id]);
    const { rows: [wrExam] } = await writing.query('SELECT id FROM exams WHERE title = $1 AND deleted_at IS NULL', [WRITING_MOCK_EXAM]);
    if (wrClass && wrExam) {
      await http(WRITING, 'PUT', `/exams/${wrExam.id}`, admin, { classIds: [wrClass.id] });
      console.log('writing: linked exam', wrExam.id, 'to class', wrClass.id);
    }

    // 6. Counts.
    const one = async (pool, sql) => Number((await pool.query(sql)).rows[0].n);
    const counts = {
      identities: await one(accounts, 'SELECT count(*) n FROM identities'),
      staff: await one(accounts, `SELECT count(*) n FROM identities WHERE role <> 'STUDENT'`),
      students: await one(accounts, `SELECT count(*) n FROM identities WHERE role = 'STUDENT'`),
      schools: await one(accounts, 'SELECT count(*) n FROM schools'),
      classes: await one(accounts, 'SELECT count(*) n FROM roster_classes WHERE "deletedAt" IS NULL'),
      memberships: await one(accounts, 'SELECT count(*) n FROM roster_class_students WHERE "removedAt" IS NULL'),
      speakingUsers: await one(speaking, 'SELECT count(*) n FROM users'),
      speakingClasses: await one(speaking, 'SELECT count(*) n FROM speaking_classes WHERE "deletedAt" IS NULL AND "platformEnabled"'),
      speakingMembers: await one(speaking, 'SELECT count(*) n FROM class_members WHERE "removedAt" IS NULL'),
      speakingExams: await one(speaking, 'SELECT count(*) n FROM exams'),
      writingTeachers: await one(writing, 'SELECT count(*) n FROM teachers'),
      writingStudents: await one(writing, 'SELECT count(*) n FROM students'),
      writingClasses: await one(writing, 'SELECT count(*) n FROM classes WHERE deleted_at IS NULL AND platform_enabled'),
      writingMembers: await one(writing, 'SELECT count(*) n FROM student_classes WHERE removed_at IS NULL'),
      writingExams: await one(writing, 'SELECT count(*) n FROM exams'),
    };
    console.log('counts', JSON.stringify(counts));
    const final = await http(ACCOUNTS, 'GET', '/sync/status', admin);
    console.log('sync/status pending', final.pending, 'failing', final.failing.length);
    check(status.pending === 0, 'unreachable');
  } finally {
    await Promise.all([accounts.end(), speaking.end(), writing.end()]);
  }
}

main().catch((error) => {
  console.error('Reset failed:', error instanceof ResetError ? error.message : (error.code || error.name) + ' ' + String(error.message).slice(0, 200));
  process.exitCode = 1;
});
