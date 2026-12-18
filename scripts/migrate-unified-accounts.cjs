'use strict';

// One-time cutover. Leave all legacy credentials, IDs, grades and credits in place.
const { createHash } = require('node:crypto');
const { join } = require('node:path');
const { parseArgs } = require('node:util');

const platforms = ['writing', 'speaking'];
const unclassified = '未分類學校';
const bcrypt = /^\$2[aby]\$(?:0[4-9]|[12][0-9]|3[01])\$[./A-Za-z0-9]{53}$/;
const normalized = value => (value ?? '').trim().toLowerCase();
const schoolOf = row => row.school?.trim() || unclassified;
const student = row => row.role === 'STUDENT';
const sha = value => createHash('sha256').update(value).digest('hex');

class Blocked extends Error {}

const sourceSql = {
  writing: {
    people: `SELECT id::text, upper(role) role, email account, name, password_hash hash,
      NULL::text school, false locked, created_at AT TIME ZONE 'UTC' created
      FROM teachers WHERE role IN ('admin','teacher')
      UNION ALL SELECT id::text, 'STUDENT', account_key, name, password_hash, school_name,
        coalesce(locked_until > now(),false), created_at AT TIME ZONE 'UTC'
      FROM students WHERE deleted_at IS NULL ORDER BY role,id`,
    classes: `SELECT id::text, name, created_by::text creator FROM classes WHERE deleted_at IS NULL ORDER BY id`,
    teachers: `SELECT class_id::text cid, teacher_id::text tid, role = 'owner' lead
      FROM teacher_classes JOIN classes c ON c.id = class_id WHERE c.deleted_at IS NULL ORDER BY cid,tid`,
    members: `SELECT m.class_id::text cid, m.student_id::text sid, m.removed_at AT TIME ZONE 'UTC' removed
      FROM student_classes m JOIN classes c ON c.id = m.class_id JOIN students s ON s.id = m.student_id
      WHERE c.deleted_at IS NULL AND s.deleted_at IS NULL ORDER BY cid,sid`,
    requests: `SELECT r.id::text, r.student_id::text sid, requested_at AT TIME ZONE 'UTC' created
      FROM student_password_reset_requests r JOIN students s ON s.id = r.student_id
      WHERE r.status = 'pending' AND s.deleted_at IS NULL ORDER BY r.id`,
    skipped: `SELECT (SELECT count(*)::int FROM teachers WHERE role NOT IN ('admin','teacher')) AS "disabledStaff",
      (SELECT count(*)::int FROM students WHERE deleted_at IS NULL AND account_key IS DISTINCT FROM student_id) AS "loginDiffersFromStudentId",
      (SELECT count(*)::int FROM students WHERE deleted_at IS NOT NULL) AS "deletedStudents",
      (SELECT count(*)::int FROM classes WHERE deleted_at IS NOT NULL) AS "deletedClasses"`,
  },
  speaking: {
    people: `SELECT id::text, role::text, email account, name, "passwordHash" hash, "schoolName" school,
      false locked, "createdAt" AT TIME ZONE 'UTC' created FROM users WHERE "deletedAt" IS NULL ORDER BY role,id`,
    classes: `SELECT id::text, name, "teacherId"::text creator FROM speaking_classes WHERE "deletedAt" IS NULL ORDER BY id`,
    teachers: `SELECT m."classId"::text cid, m."teacherId"::text tid, false lead
      FROM class_teachers m JOIN speaking_classes c ON c.id = m."classId" WHERE c."deletedAt" IS NULL ORDER BY cid,tid`,
    members: `SELECT m."classId"::text cid, m."userId"::text sid, "removedAt" AT TIME ZONE 'UTC' removed
      FROM class_members m JOIN speaking_classes c ON c.id = m."classId" JOIN users u ON u.id = m."userId"
      WHERE c."deletedAt" IS NULL AND u."deletedAt" IS NULL ORDER BY cid,sid`,
    requests: `SELECT r.id::text, r."userId"::text sid, "requestedAt" AT TIME ZONE 'UTC' created
      FROM student_password_requests r JOIN users u ON u.id = r."userId"
      WHERE r.status = 'pending' AND u."deletedAt" IS NULL ORDER BY r.id`,
    skipped: `SELECT count(*) FILTER (WHERE role <> 'STUDENT' AND "deletedAt" IS NOT NULL)::int AS "disabledStaff",
      count(*) FILTER (WHERE role = 'STUDENT' AND "deletedAt" IS NOT NULL)::int AS "deletedStudents",
      (SELECT count(*)::int FROM speaking_classes WHERE "deletedAt" IS NOT NULL) AS "deletedClasses" FROM users`,
  },
};

async function readSources(db) {
  const sources = {};
  for (const platform of platforms) {
    const source = sources[platform] = {};
    for (const [key, sql] of Object.entries(sourceSql[platform])) {
      source[key] = (await db[platform].query(sql)).rows;
    }
  }
  return sources;
}

function group(rows, key) {
  const result = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!result.has(value)) result.set(value, []);
    result.get(value).push(row);
  }
  return result;
}

function inspect(sources) {
  const report = { staffPairs: 0, roleConflicts: 0, differentStaffHashes: 0, studentLoginCollisions: 0 };
  for (const platform of platforms) {
    const { people, classes, teachers, members, requests, skipped } = sources[platform];
    const students = people.filter(student);
    const schools = new Map(students.map(s => [s.id, schoolOf(s)]));
    const active = members.filter(m => !m.removed);
    const classMembers = group(active, m => m.cid);
    const leads = group(teachers.filter(t => t.lead), t => t.cid);
    const enrolled = new Set(active.map(m => m.sid));
    report[platform] = {
      ...skipped[0], admins: people.filter(p => p.role === 'ADMIN').length,
      teachers: people.filter(p => p.role === 'TEACHER').length,
      students: students.length, historyOnly: students.filter(s => !enrolled.has(s.id)).length,
      classes: classes.length, activeMembers: active.length, removedMembers: members.length - active.length,
      schools: new Set(schools.values()).size, blankSchools: students.filter(s => !s.school?.trim()).length,
      mixedSchoolClasses: [...classMembers.values()].filter(rows => new Set(rows.map(r => schools.get(r.sid))).size > 1).length,
      ambiguousLeads: platform === 'writing' ? classes.filter(c => leads.get(c.id)?.length !== 1).length : 0,
      invalidLogins: people.filter(p => !normalized(p.account) || p.account.trim().length > 200).length,
      invalidHashes: people.filter(p => !bcrypt.test(p.hash)).length,
      locked: people.filter(p => p.locked).length, pendingPasswordRequests: requests.length,
    };
  }
  const logins = group(platforms.flatMap(p => sources[p].people), p => normalized(p.account));
  for (const rows of logins.values()) {
    if (rows.length < 2) continue;
    if (rows.some(student)) report.studentLoginCollisions++;
    else {
      report.staffPairs++;
      if (new Set(rows.map(r => r.role)).size > 1) report.roleConflicts++;
      if (new Set(rows.map(r => r.hash)).size > 1) report.differentStaffHashes++;
    }
  }
  return report;
}

// Stable UUIDs make a retry safe even if only one database acknowledged COMMIT.
function uuid(...parts) {
  const hex = sha(JSON.stringify(['aew-account-cutover-v1', ...parts]));
  return [hex.slice(0, 8), hex.slice(8, 12), '8' + hex.slice(13, 16), 'a' + hex.slice(17, 20), hex.slice(20, 32)].join('-');
}

function check(condition, reason) {
  if (!condition) throw new Blocked(reason);
}

function planMigration(sources, { staffPassword, mixedSchools } = {}) {
  const report = inspect(sources);
  check(!report.roleConflicts, 'Staff role mismatch');
  check(!report.studentLoginCollisions, 'Student login collision. Resolve before migrating');
  check(!staffPassword || platforms.includes(staffPassword), 'Invalid staff password source');
  check(!mixedSchools || mixedSchools === 'unclassified', 'Invalid mixed schools policy');
  check(!report.differentStaffHashes || staffPassword, 'Different staff hashes. Review before selecting --staff-password=writing or speaking');
  const tables = {
    schools: [], identities: [], school_teachers: [], roster_classes: [], roster_class_teachers: [],
    roster_class_students: [], platform_links: [], class_platform_links: [], password_requests: [],
  };
  const bridges = { writing: { teachers: [], students: [], classes: [] }, speaking: { users: [], speaking_classes: [] } };
  const logins = new Map();
  const schools = new Map();
  const schoolTeachers = new Set();
  const school = name => {
    check(name.length <= 200, 'School name too long for roster sync');
    if (!schools.has(name)) {
      const code = 'L' + sha(name).slice(0, 7).toUpperCase();
      schools.set(name, { id: uuid('school', name), name, code, speakingDefault: false, writingDefault: false });
    }
    return schools.get(name);
  };

  for (const platform of platforms) {
    const writing = platform === 'writing';
    const summary = report[platform];
    check(!summary.invalidLogins && !summary.invalidHashes, 'Invalid legacy login or bcrypt hash on ' + platform);
    check(!summary.locked, 'Student accounts still locked on ' + platform);
    check(!summary.mixedSchoolClasses || mixedSchools, 'Review mixed-school classes before selecting --mixed-schools=unclassified');
    const { people, classes, members, teachers, requests } = sources[platform];
    const local = bridges[platform];
    const staffIds = new Map();
    const students = new Map();
    const active = new Set(members.filter(m => !m.removed).map(m => m.sid));
    const byClass = group(members, m => m.cid);
    const teachersByClass = group(teachers, t => t.cid);
    for (const person of people) {
      const { id, name, role, hash, created } = person;
      check(name?.trim() && name.trim().length <= 120, 'Invalid name for roster sync on ' + platform);
      check(['ADMIN', 'TEACHER', 'STUDENT'].includes(role), 'Unsupported role on ' + platform);
      const key = normalized(person.account);
      const isStudent = student(person);
      const schoolId = isStudent ? school(schoolOf(person)).id : null;
      let identity = logins.get(key);
      if (identity) {
        check(!isStudent && identity.role === role && !identity[platform + 'Enabled'], 'Ambiguous account');
        if (staffPassword === platform) identity.passwordHash = hash;
        if (created < identity.createdAt) identity.createdAt = created;
      } else {
        identity = {
          id: uuid(platform, role, id), role, name, account: isStudent ? person.account.trim() : key,
          passwordHash: hash, authVersion: 0, speakingEnabled: false, writingEnabled: false,
          schoolId, disabledAt: null, createdAt: created,
        };
        logins.set(key, identity);
      }
      if (isStudent) students.set(id, identity);
      else {
        check(/^[^@\s]+@[^@\s]+$/.test(key), 'Staff login must be an email');
        identity[platform + 'Enabled'] = true;
        staffIds.set(id, identity.id);
      }
      tables.platform_links.push({ identityId: identity.id, platform, localId: id });
      const rows = writing ? isStudent ? local.students : local.teachers : local.users;
      rows.push({ id, target: identity.id, enabled: !isStudent || active.has(id) });
    }

    for (const cls of classes) {
      check(cls.name.trim() && cls.name.trim().length <= 120, 'Invalid class name on ' + platform);
      const members = byClass.get(cls.id) || [];
      const enrolled = members.filter(m => !m.removed);
      const classId = uuid(platform, 'class', cls.id);
      const schoolsInClass = new Set(enrolled.map(m => students.get(m.sid)?.schoolId));
      const schoolId = schoolsInClass.size === 1 ? [...schoolsInClass][0] : school(unclassified).id;
      const createdBy = staffIds.get(cls.creator);
      check(createdBy && schoolId, 'Missing class creator or student on ' + platform);
      tables.roster_classes.push({
        id: classId, schoolId, name: cls.name, speakingOverride: !writing, writingOverride: writing, createdBy, deletedAt: null,
      });
      tables.class_platform_links.push({ classId, platform, localId: cls.id });
      (writing ? local.classes : local.speaking_classes).push({ id: cls.id, target: classId, enabled: true });
      const team = new Map((teachersByClass.get(cls.id) || []).map(t => [t.tid, t.lead]));
      if (!writing) team.set(cls.creator, true);
      check(team.size <= 50 && enrolled.length <= 2000, 'Roster too large for platform sync');
      check([...team.values()].filter(Boolean).length === 1, 'Expected a single lead teacher on ' + platform);
      for (const [tid, lead] of team) {
        const teacherId = staffIds.get(tid);
        check(teacherId, 'Inactive teacher assigned to class on ' + platform);
        const link = schoolId + '/' + teacherId;
        if (!schoolTeachers.has(link)) {
          schoolTeachers.add(link);
          tables.school_teachers.push({ schoolId, teacherId });
        }
        tables.roster_class_teachers.push({ classId, teacherId, lead });
      }
      for (const m of members) {
        const person = students.get(m.sid);
        check(person && (m.removed || person.schoolId === schoolId || (mixedSchools && schoolsInClass.size > 1)), 'Inconsistent class membership on ' + platform);
        tables.roster_class_students.push({ classId, studentId: person.id, removedAt: m.removed });
      }
    }
    for (const r of requests) {
      const studentId = students.get(r.sid)?.id;
      check(studentId, 'Unmatched pending reset request');
      tables.password_requests.push({
        id: uuid(platform, 'request', r.id), studentId, createdAt: r.created, resolvedAt: null, resolvedBy: null,
      });
    }
  }
  tables.identities = [...logins.values()];
  tables.schools = [...schools.values()];
  check(tables.identities.some(i => i.role === 'ADMIN'), 'No active administrator');
  check(new Set(tables.schools.map(s => s.code)).size === tables.schools.length, 'Generated school code collision');
  report.staffPasswordSource = staffPassword || 'matching';
  report.mixedSchools = mixedSchools || 'none';
  report.rows = Object.fromEntries(Object.entries(tables).map(([key, rows]) => [key, rows.length]));
  report.fingerprint = sha(JSON.stringify({ sources, tables, bridges, staffPassword, mixedSchools }));
  return { tables, bridges, report };
}

async function connect(db, key, write) {
  const env = key.toUpperCase() + '_DATABASE_URL';
  const connectionString = process.env[env];
  if (!connectionString) throw new Blocked('Missing ' + env);
  const { Client } = require(require.resolve('pg', { paths: [join(__dirname, '../server'), __dirname] }));
  const client = db[key] = new Client({ connectionString, connectionTimeoutMillis: 10000 });
  await client.connect();
  await client.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await client.query("SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s'; SET LOCAL TIME ZONE 'UTC'; SET LOCAL search_path = public; SET LOCAL row_security = off");
}

async function checkAccounts(db, tables, apply) {
  const names = [...Object.keys(tables), 'sync_jobs', 'account_aliases'];
  if (apply) await db.query('LOCK TABLE ' + names.join(', ') + ' IN SHARE ROW EXCLUSIVE MODE');
  const hasData = (await db.query('SELECT ' + names.map(n => 'EXISTS(SELECT FROM ' + n + ')').join(' OR ') + ' occupied')).rows[0].occupied;
  if (!hasData && !apply) return 'empty';
  for (const [name, rows] of Object.entries({ ...tables, sync_jobs: [], account_aliases: [] })) {
    // Explicit full-row comparison prevents a retry from overwriting any later changes.
    const expected = `SELECT * FROM jsonb_populate_recordset(NULL::${name}, $1::jsonb)`;
    const values = [JSON.stringify(rows)];
    if (!hasData && rows.length) await db.query(`INSERT INTO ${name} ${expected}`, values);
    const diff = await db.query(`WITH wanted AS (${expected})
      (SELECT * FROM wanted EXCEPT ALL SELECT * FROM ${name})
      UNION ALL (SELECT * FROM ${name} EXCEPT ALL SELECT * FROM wanted)
      LIMIT 1`, values);
    check(!diff.rowCount, 'Account center differs from plan in ' + name);
  }
  const duplicates = await db.query('SELECT 1 FROM identities GROUP BY lower(account) HAVING count(*) > 1 LIMIT 1');
  check(!duplicates.rowCount, 'Database login collation collision');
  return hasData ? 'verified' : 'inserted';
}

async function checkBridge(db, name, rows, apply) {
  const writing = ['teachers', 'students', 'classes'].includes(name);
  const classroom = name === 'classes' || name === 'speaking_classes';
  const link = classroom ? writing ? 'roster_class_id' : '"rosterClassId"' : writing ? 'identity_id' : '"identityId"';
  const enabled = writing ? 'platform_enabled' : '"platformEnabled"';
  const readOnly = writing ? 'platform_read_only' : '"platformReadOnly"';
  const version = writing ? 'identity_auth_version' : '"identityAuthVersion"';
  const expected = `jsonb_to_recordset($1::jsonb) AS p(id ${writing ? 'int' : 'uuid'}, target ${writing ? 'text' : 'uuid'}, enabled boolean)`;
  const values = [JSON.stringify(rows)];
  const invalid = `SELECT 1 FROM ${name} t FULL JOIN ${expected} ON t.id = p.id
    WHERE (t.${link} IS NOT NULL OR p.id IS NOT NULL) AND (
      t.id IS NULL OR p.id IS NULL OR
      (t.${link} IS NOT NULL AND t.${link} <> p.target) OR
      t.${enabled} <> (t.${link} IS NULL OR p.enabled)
      ${classroom ? '' : `OR t.${version} <> 0 OR t.${readOnly} <> (t.${link} IS NOT NULL AND NOT p.enabled)`}
    ) LIMIT 1`;
  check(!(await db.query(invalid, values)).rowCount, 'Conflicting legacy bridge on ' + name);
  const pending = (await db.query(`SELECT count(*)::int n FROM ${name} t JOIN ${expected} ON t.id = p.id WHERE t.${link} IS NULL`, values)).rows[0].n;
  if (apply && pending) {
    const updated = await db.query(`UPDATE ${name} t SET ${link} = p.target, ${enabled} = p.enabled
      ${classroom ? '' : `, ${readOnly} = NOT p.enabled`}
      FROM ${expected} WHERE t.id = p.id AND t.${link} IS NULL`, values);
    check(updated.rowCount === pending && (await checkBridge(db, name, rows, false)) === 0, 'Legacy bridge verification failed on ' + name);
  }
  return pending;
}

async function run(options) {
  const { inspect: inspectOnly, apply, expect } = options;
  check(!apply || (!inspectOnly && /^[0-9a-f]{64}$/.test(expect)), '--apply requires --expect=<dry-run fingerprint> and cannot use --inspect');
  check(apply || !expect, '--expect requires --apply');
  const db = {};
  const committed = [];
  try {
    for (const platform of platforms) await connect(db, platform, apply);
    if (apply) {
      await db.writing.query('LOCK TABLE teachers, students, classes, teacher_classes, student_classes, student_password_reset_requests IN SHARE ROW EXCLUSIVE MODE');
      await db.speaking.query('LOCK TABLE users, speaking_classes, class_teachers, class_members, student_password_requests IN SHARE ROW EXCLUSIVE MODE');
    }
    const sources = await readSources(db);
    if (inspectOnly) return inspect(sources);
    const { tables, bridges, report } = planMigration(sources, {
      staffPassword: options['staff-password'], mixedSchools: options['mixed-schools'],
    });
    check(!apply || expect === report.fingerprint, 'Source or policy changed. Repeat dry-run');
    await connect(db, 'accounts', apply);
    report.mode = apply ? 'apply' : 'dry-run';
    report.accountCenter = await checkAccounts(db.accounts, tables, apply);
    const counts = {};
    for (const platform of platforms) {
      for (const [name, rows] of Object.entries(bridges[platform])) {
        counts[name] = await checkBridge(db[platform], name, rows, apply);
      }
    }
    report[apply ? 'updated' : 'pending'] = counts;
    if (apply) {
      // Local bridges are inert on old revisions. Keep sign-in closed until all three commits are verified.
      for (const key of [...platforms, 'accounts']) {
        await db[key].query('COMMIT');
        committed.push(key);
      }
    }
    return report;
  } catch (error) {
    if (apply) console.error('Keep traffic off the new revisions. Confirmed commits: ' + (committed.join(', ') || 'none') + '. Recheck with dry-run.');
    throw error;
  } finally {
    await Promise.allSettled(Object.values(db).map(client => client.end()));
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    inspect: { type: 'boolean' }, apply: { type: 'boolean' }, expect: { type: 'string' },
    'staff-password': { type: 'string' }, 'mixed-schools': { type: 'string' },
  } });
  console.log(JSON.stringify(await run(values), null, 2));
}

module.exports = { inspect, planMigration, run };

if (require.main === module) main().catch(error => {
  // PostgreSQL errors can include query parameters and duplicate keys.
  console.error(error instanceof Blocked ? error.message : 'Migration failed (' + (error.code || 'internal error') + ')');
  process.exitCode = 1;
});
