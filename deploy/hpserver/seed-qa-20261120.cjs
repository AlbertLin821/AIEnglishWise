const fs = require('node:fs');
const crypto = require('node:crypto');
const bcrypt = require('/app/server/node_modules/bcryptjs');
const mode = process.argv[2];
const tag = 'qa20261120-' + Date.now();
const password = 'Qa!' + crypto.randomBytes(15).toString('base64url');
async function main() {
  let db, pool;
  const result = { tag, password, mode };
  if (mode === 'writing') {
    const { PrismaClient } = require('/app/server/node_modules/@prisma/client');
    const { PrismaPg } = require('/app/server/node_modules/@prisma/adapter-pg');
    const { Pool } = require('/app/server/node_modules/pg');
    pool = new Pool({ connectionString: process.env.DATABASE_URL }); db = new PrismaClient({ adapter: new PrismaPg(pool) });
  } else db = new (require('/app/speaking/apps/api/node_modules/@prisma/client').PrismaClient)();
  try {
    if (!new URL(process.env.DATABASE_URL).pathname.endsWith('/' + mode)) throw Error('Wrong database');
    const hash = await bcrypt.hash(password, 10);
    if (mode === 'writing') {
      const teachers = [];
      for (const role of ['admin', 'teacher', 'teacher']) teachers.push(await db.teacher.create({ data: { email: `${tag}-${teachers.length}@example.invalid`, name: `QA ${role} ${teachers.length}`, role, passwordHash: hash } }));
      result.admin = teachers[0]; result.teacher = teachers[1]; result.otherTeacher = teachers[2];
      const classroom = await db.class.create({ data: { name: tag, createdBy: teachers[0].id, teachers: { create: { teacherId: teachers[1].id } } } });
      result.classId = classroom.id;
      result.student = await db.student.create({ data: { studentId: tag, accountKey: tag, name: 'QA Writing learner', passwordHash: hash, classes: { create: { classId: classroom.id } } } });
      result.exams = {};
      for (const kind of ['practice', 'assessment', 'timeout']) {
        const exam = await db.exam.create({ data: { title: `${tag}-${kind}`, createdBy: teachers[1].id, schoolName: 'OutWise QA', kind: kind === 'practice' ? 'practice' : 'assessment', maxRuns: 3, status: 'published', timeLimit: kind === 'timeout' ? 1 : 30, startTime: new Date(Date.now() - 60000), endTime: new Date(Date.now() + 86400000), aiSettings: { revisionLimit: 3, scoreLimit: 3, revisionPrompts: ['', '', ''], revisionTopics: ['both', 'both', 'both'], scorePrompt: '', feedbackLanguage: 'en', feedbackLanguagePolicy: 'teacher' }, examClasses: { create: { classId: classroom.id } }, questions: { create: { type: 'email_writing', content: 'Write an email inviting a friend to visit your town. Suggest two activities and ask about their travel plans.', orderNum: 1, timeLimit: kind === 'timeout' ? 1 : 30, maxPoints: 100 } } }, include: { questions: true } });
        result.exams[kind] = { id: exam.id, title: exam.title, questionId: exam.questions[0].id };
      }
    } else {
      for (const role of ['ADMIN', 'TEACHER', 'STUDENT']) result[role.toLowerCase()] = await db.user.create({ data: { email: `${tag}-${role.toLowerCase()}@example.invalid`, name: `QA ${role}`, role, passwordHash: hash } });
      const classroom = await db.speakingClass.create({ data: { name: tag, teacherId: result.teacher.id, members: { create: { userId: result.student.id } } } });
      result.classId = classroom.id;
      result.tasks = await db.task.findMany({ where: { exam: { classId: null } }, select: { id: true, taskType: true, examId: true }, orderBy: { order: 'asc' } });
      const examId = result.tasks[0].examId;
      const response = await fetch('http://localhost:3002/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: result.teacher.email, password }) });
      const session = await response.json();
      const published = await fetch(`http://localhost:3002/api/teaching/classes/${classroom.id}/publications`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.accessToken }, body: JSON.stringify({ examId, maxRuns: 3, active: true, feedbackLocale: 'EN' }) });
      if (!published.ok) throw Error('QA publication failed ' + published.status);
      result.examId = examId;
    }
    for (const key of ['admin', 'teacher', 'otherTeacher', 'student']) if (result[key]) { const row = result[key]; result[key] = { id: row.id, email: row.email, studentId: row.studentId }; }
    fs.writeFileSync(`/tmp/outwise-qa-${mode}.json`, JSON.stringify(result), { mode: 0o600 });
    console.log(`${mode}: isolated QA accounts and class created (${tag}).`);
  } finally { await db.$disconnect(); if (pool) await pool.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
