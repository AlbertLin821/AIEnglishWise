// Builds the showcase school in the account center: removes the old trial schools, then creates
// one school, one class and N students through RosterService, so the normal roster sync carries
// them to Speaking and Writing. Run inside an image that has the accounts app, with DATABASE_URL
// pointing at the accounts database and the sync worker running:
//
//   node setup-demo-school.mjs plan      (read only: prints what purge and create would do)
//   node setup-demo-school.mjs purge     (needs DEMO_CONFIRM=purge)
//   node setup-demo-school.mjs create    (needs DEMO_STUDENT_PASSWORD)
//
// Settings: DEMO_PURGE_SCHOOLS (JSON array of school names), DEMO_SCHOOL_NAME, DEMO_SCHOOL_CODE,
// DEMO_CLASS_NAME, DEMO_COUNT, DEMO_ADMIN (account of the admin recorded as the class creator),
// DEMO_TEACHER (account of the lead teacher: both platforms refuse a class without a teacher).
// Every step can be run again: finished work is skipped.
import { setTimeout as delay } from 'node:timers/promises';

const APP = process.env.ACCOUNTS_DIST || '/app/speaking/apps/accounts/dist';
const { PrismaService } = await import(APP + '/prisma/prisma.service.js');
const { RosterService } = await import(APP + '/roster/roster.service.js');
const { enqueueClass, enqueueIdentity } = await import(APP + '/sync/outbox.js');

const step = process.argv[2];
const PURGE = JSON.parse(process.env.DEMO_PURGE_SCHOOLS || '[]');
const SCHOOL = process.env.DEMO_SCHOOL_NAME || 'Demo School';
const CODE = process.env.DEMO_SCHOOL_CODE || 'DEMO';
const CLASS = process.env.DEMO_CLASS_NAME || 'Demo Class';
const COUNT = Number(process.env.DEMO_COUNT || 500);
const ADMIN = process.env.DEMO_ADMIN || '';
const TEACHER = process.env.DEMO_TEACHER || '';
const WIDTH = Math.max(2, String(COUNT).length);

const db = new PrismaService();
const roster = new RosterService(db);

function check(ok, message) {
  if (!ok) throw new Error(message);
}

/** Waits until the sync worker has pushed everything and nothing is failing. */
async function synced(label) {
  for (let i = 0; i < 360; i++) {
    const [pending, failing] = await Promise.all([
      db.syncJob.count({ where: { doneAt: null } }),
      db.syncJob.count({ where: { doneAt: null, attempts: { gt: 6 } } }),
    ]);
    if (!pending) return console.log(label + ': synced');
    check(!failing, label + ': ' + failing + ' sync jobs keep failing; see sync_jobs.lastError');
    if (i % 6 === 0) console.log(label + ': waiting for sync, ' + pending + ' jobs left');
    await delay(5000);
  }
  throw new Error(label + ': sync did not finish in 30 minutes');
}

async function purgeTargets() {
  const schools = await db.school.findMany({
    where: { name: { in: PURGE } },
    include: { students: { select: { id: true, account: true, name: true, role: true } }, classes: { select: { id: true, name: true } }, teachers: true },
    orderBy: { name: 'asc' },
  });
  for (const s of schools) {
    console.log(`purge ${s.name}: ${s.students.length} students (${s.students.map((x) => x.account).join(', ') || 'none'}), ${s.classes.length} classes, ${s.teachers.length} teachers`);
    check(s.classes.length === 0, s.name + ' still has classes; this script only removes schools without classes');
    check(s.students.every((x) => x.role === 'STUDENT'), s.name + ' holds a non-student identity');
  }
  const missing = PURGE.filter((name) => !schools.some((s) => s.name === name));
  if (missing.length) console.log('already gone: ' + missing.join(', '));
  return schools;
}

async function purge() {
  check(process.env.DEMO_CONFIRM === 'purge', 'Set DEMO_CONFIRM=purge to delete the schools and their students');
  const schools = await purgeTargets();
  const students = schools.flatMap((s) => s.students);
  // First tell the platforms: memberships end and the accounts are disabled, then wait for the push.
  await db.$transaction(async (tx) => {
    const now = new Date();
    const memberships = await tx.rosterClassStudent.findMany({ where: { studentId: { in: students.map((s) => s.id) }, removedAt: null }, select: { classId: true } });
    await tx.rosterClassStudent.updateMany({ where: { studentId: { in: students.map((s) => s.id) }, removedAt: null }, data: { removedAt: now } });
    await tx.identity.updateMany({ where: { id: { in: students.map((s) => s.id) } }, data: { disabledAt: now, authVersion: { increment: 1 } } });
    await tx.refreshToken.updateMany({ where: { identityId: { in: students.map((s) => s.id) }, revokedAt: null }, data: { revokedAt: now } });
    for (const classId of new Set(memberships.map((m) => m.classId))) await enqueueClass(tx, classId);
    for (const s of students) await enqueueIdentity(tx, s.id);
  }, { timeout: 60_000 });
  await synced('purge');
  // Platform ids of the removed accounts, so their platform rows can be hidden afterwards.
  const links = await db.platformLink.findMany({ where: { identityId: { in: students.map((s) => s.id) } } });
  console.log('PLATFORM_ROWS ' + JSON.stringify(links.map((l) => ({ platform: l.platform, localId: l.localId }))));
  await db.$transaction(async (tx) => {
    await tx.syncJob.deleteMany({ where: { kind: 'identity', refId: { in: students.map((s) => s.id) } } });
    await tx.identity.deleteMany({ where: { id: { in: students.map((s) => s.id) }, role: 'STUDENT' } });
  });
  for (const s of schools) {
    // Older builds have no deleteSchool: apply the same rule here (no class, no student left).
    if (roster.deleteSchool) await roster.deleteSchool(s.id);
    else await db.$transaction(async (tx) => {
      const [classes, left] = await Promise.all([tx.rosterClass.count({ where: { schoolId: s.id } }), tx.identity.count({ where: { schoolId: s.id } })]);
      check(!classes && !left, s.name + ' is not empty');
      const members = await tx.schoolTeacher.findMany({ where: { schoolId: s.id }, select: { teacherId: true } });
      await tx.school.delete({ where: { id: s.id } });
      for (const m of members) await enqueueIdentity(tx, m.teacherId);
    }, { isolationLevel: 'Serializable' });
    console.log('deleted school ' + s.name);
  }
}

const numbers = () => Array.from({ length: COUNT }, (_, i) => String(i + 1).padStart(WIDTH, '0'));

async function create() {
  const password = process.env.DEMO_STUDENT_PASSWORD || '';
  check(password.length >= 8, 'Set DEMO_STUDENT_PASSWORD (8 characters or more)');
  const admin = await db.identity.findFirst({ where: { account: ADMIN, role: 'ADMIN', disabledAt: null } });
  check(admin, 'DEMO_ADMIN must be the account of an active admin');
  const actor = { id: admin.id, role: 'ADMIN' };
  const teacher = await db.identity.findFirst({ where: { account: TEACHER, role: 'TEACHER', disabledAt: null } });
  check(teacher?.speakingEnabled && teacher.writingEnabled, 'DEMO_TEACHER must be an active teacher with both platforms');

  let school = await db.school.findFirst({ where: { OR: [{ name: SCHOOL }, { code: CODE }] } });
  if (school) check(school.name === SCHOOL && school.code === CODE, 'A different school already uses this name or code');
  else school = await roster.createSchool({ name: SCHOOL, code: CODE, speakingDefault: true, writingDefault: true });
  check(school.speakingDefault && school.writingDefault, SCHOOL + ' must run both platforms');

  let cls = await db.rosterClass.findFirst({ where: { schoolId: school.id, name: CLASS, deletedAt: null } });
  if (!cls) cls = await roster.createClass(actor, { schoolId: school.id, name: CLASS });
  await roster.addSchoolTeacher(school.id, teacher.id);
  await roster.putClassTeacher(actor, cls.id, teacher.id, { lead: true });
  await synced('class');

  // 100 at a time keeps each import inside one short transaction.
  const rows = numbers().map((n) => ({ studentNumber: n, name: 'Student ' + n }));
  for (let i = 0; i < rows.length; i += 100) {
    const result = await roster.importStudents(actor, cls.id, { rows: rows.slice(i, i + 100), initialPassword: password });
    check(!result.rejected.length, 'Import rejected rows: ' + JSON.stringify(result.rejected.slice(0, 5)));
    console.log(`students ${i + 1}-${Math.min(i + 100, rows.length)}: created ${result.created}, already there ${result.updated}`);
    await synced('students');
  }

  const [members, links] = await Promise.all([
    db.rosterClassStudent.count({ where: { classId: cls.id, removedAt: null } }),
    db.platformLink.groupBy({ by: ['platform'], where: { identity: { schoolId: school.id } }, _count: true }),
  ]);
  console.log(`${SCHOOL} / ${CLASS}: ${members} students; platform accounts ${links.map((l) => l.platform + ' ' + l._count).join(', ')}`);
  check(members === COUNT && links.length === 2 && links.every((l) => l._count === COUNT), 'The roster is not complete on both platforms');
}

async function plan() {
  await purgeTargets();
  const school = await db.school.findFirst({ where: { OR: [{ name: SCHOOL }, { code: CODE }] }, include: { classes: { where: { deletedAt: null } }, _count: { select: { students: true } } } });
  console.log(school
    ? `create: ${school.name} (${school.code}) exists with ${school._count.students} students, classes: ${school.classes.map((c) => c.name).join(', ') || 'none'}`
    : `create: ${SCHOOL} (${CODE}) / ${CLASS} with ${CODE}-${numbers()[0]} to ${CODE}-${numbers().at(-1)}`);
  console.log('pending sync jobs: ' + (await db.syncJob.count({ where: { doneAt: null } })));
}

try {
  await db.$connect();
  check(['plan', 'purge', 'create'].includes(step), 'Usage: node setup-demo-school.mjs plan|purge|create');
  await { plan, purge, create }[step]();
} catch (error) {
  console.error('Stopped: ' + (error?.response?.code || error?.message || error));
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
