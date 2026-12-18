'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { inspect, planMigration, run } = require('./migrate-unified-accounts.cjs');

const hash = '$2b$10$' + 'a'.repeat(53);
const alternate = '$2b$10$' + 'b'.repeat(53);
const created = new Date('2026-01-01T00:00:00Z');
const staff = { id: '1', role: 'ADMIN', name: 'Staff', account: 'ADMIN@example.org', created, hash };
const student = { id: '1', role: 'STUDENT', name: 'Student', account: '007', created, hash, school: 'A' };

function fixture() {
  return {
    writing: {
      people: [staff, student, { ...student, id: '2', account: '008', school: '' }].map(p => ({ ...p })),
      classes: [{ id: '1', name: 'Class', creator: '1' }],
      teachers: [{ cid: '1', tid: '1', lead: true }],
      members: [{ cid: '1', sid: '1', removed: null }, { cid: '1', sid: '2', removed: created }],
      requests: [{ id: '5', sid: '2', created }],
      skipped: [{}],
    },
    speaking: {
      people: [{ ...staff, id: 'a', account: 'admin@example.org' }, { ...student, id: 'b', account: 'student@example.org' }],
      classes: [{ id: 'c', name: 'Class', creator: 'a' }],
      teachers: [],
      members: [{ cid: 'c', sid: 'b', removed: null }],
      requests: [],
      skipped: [{}],
    },
  };
}

test('matches staff by email, keeps student logins, local keys and class memberships separate', () => {
  const sources = fixture();
  const { tables, bridges, report } = planMigration(sources);
  assert.deepEqual(tables.identities.map(i => i.account), ['admin@example.org', '007', '008', 'student@example.org']);
  assert.equal(tables.identities[0].role, 'ADMIN');
  assert.equal(tables.identities[0].writingEnabled && tables.identities[0].speakingEnabled, true);
  assert.equal(bridges.writing.teachers[0].target, bridges.speaking.users[0].target);
  assert.notEqual(bridges.writing.students[0].target, bridges.speaking.users[1].target);
  assert.notEqual(bridges.writing.students[0].target, bridges.writing.teachers[0].target);
  assert.equal(bridges.writing.students[1].enabled, false);
  assert.equal(tables.roster_class_students[1].removedAt, created);
  assert.equal(tables.password_requests[0].studentId, bridges.writing.students[1].target);
  assert.deepEqual(tables.roster_classes.map(c => [c.writingOverride, c.speakingOverride]), [[true, false], [false, true]]);
  assert.equal(tables.class_platform_links.length, 2);
  assert.equal(tables.platform_links.length, 5);
  assert.equal(tables.school_teachers.length, 1);
  assert.equal(report.writing.historyOnly, 1);
  assert.deepEqual(planMigration(fixture()).report, report);
  assert.doesNotMatch(JSON.stringify([inspect(sources), report]), /example\.org|\$2b\$|"007"|"008"/);
});

test('refuses ambiguous or unusable logins and role changes', () => {
  for (const [patch, reason] of [
    [{ account: '007' }, /collision/],
    [{ account: 'ADMIN@example.org' }, /collision/],
    [{ hash: null }, /bcrypt/],
    [{ locked: true }, /locked/],
    [{ account: '' }, /login/],
    [{ account: '0'.repeat(201) }, /login/],
  ]) {
    const sources = fixture();
    Object.assign(sources.speaking.people[1], patch);
    assert.throws(() => planMigration(sources), reason);
  }
  const sources = fixture();
  sources.speaking.people[0].role = 'TEACHER';
  assert.throws(() => planMigration(sources, { staffPassword: 'writing' }), /role mismatch/);
  sources.speaking.people[0].role = 'ADMIN';
  sources.writing.people.push({ ...staff, id: '3' });
  assert.throws(() => planMigration(sources), /Ambiguous/);
});

test('requires a password source when bcrypt hashes differ and binds that choice to the fingerprint', () => {
  const sources = fixture();
  sources.speaking.people[0].hash = alternate;
  assert.throws(() => planMigration(sources), /Different staff hashes/);
  const writing = planMigration(sources, { staffPassword: 'writing' });
  const speaking = planMigration(sources, { staffPassword: 'speaking' });
  assert.equal(writing.tables.identities[0].passwordHash, hash);
  assert.equal(speaking.tables.identities[0].passwordHash, alternate);
  assert.notEqual(writing.report.fingerprint, speaking.report.fingerprint);
  sources.writing.people[1].hash = alternate;
  assert.notEqual(writing.report.fingerprint, planMigration(sources, { staffPassword: 'writing' }).report.fingerprint);
});

test('retains each original school and limits teacher access to the mixed class school', () => {
  const sources = fixture();
  sources.writing.people[2].school = 'B';
  sources.writing.members[1].removed = null;
  sources.speaking = { people: [], classes: [], members: [], teachers: [], requests: [], skipped: [{}] };
  assert.throws(() => planMigration(sources), /mixed-school/);
  const { tables } = planMigration(sources, { mixedSchools: 'unclassified' });
  const school = name => tables.schools.find(s => s.name === name).id;
  assert.equal(tables.roster_classes[0].schoolId, school('未分類學校'));
  assert.deepEqual(tables.school_teachers.map(t => t.schoolId), [school('未分類學校')]);
  assert.deepEqual(tables.identities.slice(1).map(i => i.schoolId), [school('A'), school('B')]);
});

test('preserves co-teaching while keeping the original creator distinct from the lead', () => {
  const sources = fixture();
  sources.writing.people.push({ ...staff, id: '2', role: 'TEACHER', account: 'staff@example.org' });
  sources.writing.teachers[0].lead = false;
  sources.writing.teachers.push({ tid: '2', cid: '1', lead: true });
  const { tables } = planMigration(sources);
  assert.equal(tables.roster_classes[0].createdBy, tables.roster_class_teachers[0].teacherId);
  assert.equal(tables.roster_class_teachers[0].lead, false);
  assert.equal(tables.roster_class_teachers[1].lead, true);
  sources.writing.teachers[0].lead = true;
  assert.throws(() => planMigration(sources), /single lead/);
});

test('prevents writes without a dry-run fingerprint or with an inspection flag', async () => {
  await assert.rejects(run({ apply: true }), /requires --expect/);
  await assert.rejects(run({ apply: true, inspect: true, expect: 'a'.repeat(64) }), /cannot use --inspect/);
});
