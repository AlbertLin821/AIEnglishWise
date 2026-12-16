// Disposable local databases only. Migrate both schemas and build the speaking API before running.
const assert = require("node:assert/strict");
const path = require("node:path");
const url = new URL(process.env.ROSTER_TEST_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/roster_w");
process.env.TS_NODE_PROJECT = path.resolve(
  __dirname,
  "../server/tsconfig.json",
);
require("../server/node_modules/ts-node/register/transpile-only");
const { PrismaClient } = require("../server/node_modules/@prisma/client");
const { PrismaPg } = require("../server/node_modules/@prisma/adapter-pg");
const {
  StudentsService,
} = require("../server/src/students/students.service.ts");
const { AuthService } = require("../server/src/auth/auth.service.ts");
const {
  PrismaClient: Speech,
} = require("../speaking/apps/api/node_modules/@prisma/client");
const run = Date.now();
async function writing() {
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.href }),
  });
  const auth = new AuthService(db, { sign: () => "stub" });
  const { ClassesService } = require('../server/src/classes/classes.service.ts');
  const classes = new ClassesService(db);
  const service = new StudentsService(db, null, auth);
  try {
    const staff = (role) =>
      db.teacher.create({
        data: {
          email: role + run + "@example.org",
          name: role,
          role,
          passwordHash: "test",
        },
      });
    const admin = await staff("admin");
    const teacher = await staff("teacher");
    const room = await db.class.create({
      data: {
        createdBy: admin.id,
        name: "Class A",
        teachers: { create: { teacherId: teacher.id, role: "member" } },
      },
    });
    const other = await db.class.create({
      data: { createdBy: admin.id, name: "Class B" },
    });
    const initialPassword = require('node:crypto').randomBytes(18).toString('base64url');
    const importedPassword = require('node:crypto').randomBytes(18).toString('base64url');
    const rows = [1, 2].map((n) => ({
      studentId: "00" + run + n,
      schoolName: "School",
      name: "Test " + n,
    }));
    const first = await service.create(
      { ...rows[0], initialPassword: initialPassword, classId: room.id },
      teacher,
    );
    assert.ok(!("passwordHash" in first));
    const result = await service.bulkImport(
      rows.map(row => ({ ...row, initialPassword: row === rows[1] ? importedPassword : require('node:crypto').randomBytes(18).toString('base64url') })),
      room.id,
      admin,
      undefined,

    );
    assert.equal(result.errors.length, 0);
    assert.equal(result.created, 1);
    const login = (i, password) =>
      auth.verifyStudent(rows[i].studentId, password);
    await login(0, initialPassword);
    await login(1, importedPassword);
    const studentIds = (await service.findByClass(room.id, teacher)).map(
      (row) => row.id,
    );
    assert.equal(studentIds.length, 2);
    const passwords = studentIds.map(() => require('node:crypto').randomBytes(18).toString('base64url'));
    const changed = (index) => passwords[studentIds.findIndex(id => (id === first.id) === (index === 0))];
    const data = { classId: room.id, studentIds, passwords };
    await assert.rejects(
      service.resetPasswords({ ...data, classId: other.id }, teacher),
    );
    await assert.rejects(
      service.resetPasswords(
        { ...data, studentIds: [first.id, 9999999] },
        teacher,
      ),
    );
    await login(0, initialPassword);
    await auth.requestStudentPasswordReset(rows[0].studentId);
    await service.resetPasswords(data, teacher);
    await assert.rejects(login(0, initialPassword));
    await login(0, changed(0));
    await login(1, changed(1));
    assert.equal(
      await db.studentPasswordResetRequest.count({
        where: { studentId: first.id, status: "pending" },
      }),
      0,
    );
    await service.delete(first.id, teacher, room.id);
    await login(0, changed(0));
    await assert.rejects(service.resetPasswords(data, teacher));
    await assert.rejects(classes.clearStudents(room.id, teacher, true));
    await classes.clearStudents(room.id, teacher);
    await login(1, 'changed');
    await service.delete(first.id, admin);
    await assert.rejects(login(0, changed(0)));
    console.log("Writing PostgreSQL OK");
  } finally {
    await db.$disconnect();
  }
}
async function speaking() {
  const root = "../speaking/apps/api/dist/";
  const { AuthService } = await import(root + "auth/auth.service.js");
  const { AccountSecurityService } = await import(
    root + "auth/account-security.service.js"
  );
  const { TeachingModule } = await import(root + "users/teaching.module.js");
  const TeachingService = Reflect.getMetadata("providers", TeachingModule)[0];
  const db = new Speech({
    datasourceUrl: url.href.replace("/roster_w", "/roster_s"),
  });
  const auth = new AuthService(
    db,
    { signAsync: async () => "stub" },
    { get: () => 1 },
  );
  const service = new AccountSecurityService(db, {});
  const teach = new TeachingService(db);
  try {
    const staff = (role) =>
      db.user.create({
        data: {
          email: role + run + "@example.org",
          name: role,
          role,
          passwordHash: "test",
        },
      });
    const admin = await staff("ADMIN");
    const teacher = await staff("TEACHER");
    const room = await teach.saveClass(admin, {
      name: "A",
      emails: [],
      assistantEmails: [teacher.email],
    });
    const other = await teach.saveClass(admin, { name: "B", emails: [] });
    assert.equal((await teach.classes(teacher)).length, 1);
    assert.equal(
      (await teach.importClasses(admin, ["C" + run, "C" + run])).created,
      1,
    );
    const initialPassword = require('node:crypto').randomBytes(18).toString('base64url');
    const importedPassword = require('node:crypto').randomBytes(18).toString('base64url');
    const students = [1, 2].map((n) => ({
      email: "s" + run + n + "@example.org",
      schoolName: "School",
      name: "Test " + n,
    }));
    const first = await service.createAccount(teacher, {
      ...students[0],
      role: "STUDENT",
      classId: room.id,
      password: initialPassword,
    });
    const input = { students: students.map(row => ({ ...row, initialPassword: row === students[1] ? importedPassword : require('node:crypto').randomBytes(18).toString('base64url') })), classId: room.id };
    await assert.rejects(service.importStudents(teacher, input));
    assert.equal((await service.importStudents(admin, input)).created, 1);
    const login = (i, password) =>
      auth.login({ email: students[i].email, password });
    await login(0, initialPassword);
    await login(1, importedPassword);
    const studentIds = (await teach.owned(teacher, room.id)).members.map(
      (row) => row.userId,
    );
    assert.equal(studentIds.length, 2);
    const passwords = studentIds.map(() => require('node:crypto').randomBytes(18).toString('base64url'));
    const changed = (index) => passwords[studentIds.findIndex(id => (id === first.id) === (index === 0))];
    const data = { classId: room.id, studentIds, passwords };
    await assert.rejects(
      service.resetStudents(teacher, { ...data, classId: other.id }),
    );
    await assert.rejects(
      service.resetStudents(teacher, {
        ...data,
        studentIds: [first.id, teacher.id],
      }),
    );
    await login(0, initialPassword);
    await service.requestStudentReset(students[0].email);
    await service.resetStudents(teacher, data);
    assert.equal(
      await db.refreshToken.count({
        where: { userId: first.id, revokedAt: null },
      }),
      0,
    );
    assert.equal(
      await db.studentPasswordRequest.count({
        where: { userId: first.id, status: "pending" },
      }),
      0,
    );
    await assert.rejects(login(0, initialPassword));
    await login(0, changed(0));
    await login(1, changed(1));
    await assert.rejects(teach.removeStudent(teacher, room.id, first.id, true));
    await teach.removeStudent(teacher, room.id, first.id, false);
    await login(0, changed(0));
    await assert.rejects(service.resetStudents(teacher, data));
    await teach.removeStudent(admin, room.id, first.id, true);
    await assert.rejects(login(0, changed(0)));
    await teach.clearRoster(teacher, room.id);
    await login(1, changed(1));
    const notice = await teach.saveAnnouncement(admin, {
      title: "Test",
      content: "Example",
      isActive: false,
    });
    assert.ok(
      !(await teach.announcements(teacher)).some((n) => n.id === notice.id),
    );
    await teach.saveAnnouncement(admin, {
      id: notice.id,
      title: "Test",
      content: "Example",
      isActive: true,
    });
    assert.ok(
      (await teach.announcements(teacher)).some((n) => n.id === notice.id),
    );
    await teach.removeAnnouncement(admin, notice.id);
    assert.ok(
      (await teach.accounts(admin, true)).every((a) => !("passwordHash" in a)),
    );
    assert.throws(() => teach.accounts(teacher, true));
    await teach.monitor(admin, true);
    await teach.monitor(admin, false);
    await assert.rejects(teach.monitor(teacher, true));
    console.log("Speaking PostgreSQL OK");
  } finally {
    await db.$disconnect();
  }
}
writing()
  .then(speaking)
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
