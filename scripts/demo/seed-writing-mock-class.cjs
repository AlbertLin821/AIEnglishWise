// 本機 Docker 專用：檢查寫作的「模擬一班」是否已由帳號中心同步完成（50 位學生 DEMO-01 到 DEMO-50）。
// 班級與學生現在只由帳號中心建立（scripts/demo/reset-unified-accounts.cjs），這支腳本不再建立或修改任何資料。
// DEMO-33 到 DEMO-50 的名字與 seed-speaking-mock-exams.cjs 的 NEW_NAMES 相同，同一個號碼在兩邊是同一位模擬學生。
const { PrismaClient } = require('/app/server/node_modules/@prisma/client');
const { PrismaPg } = require('/app/server/node_modules/@prisma/adapter-pg');
const { Pool } = require('/app/server/node_modules/pg');

const CLASS_NAME = '模擬一班';
const TARGET = 50;
const NEW_NAMES = ['張書瑋', '陳品潔', '黃柏睿', '李沛珊', '王昱翔', '林芷瑄', '吳承翰', '劉芸萱', '蔡宗翰',
  '楊子晴', '許睿哲', '鄭雅雯', '謝承佑', '郭芯妤', '洪子翔', '曾若晴', '邱柏宇', '廖子涵'];

async function main() {
  const database = new URL(process.env.DATABASE_URL);
  if (database.hostname !== 'postgres' || database.pathname !== '/writing') throw new Error('Expected the local Writing database');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const classroom = await db.class.findFirst({ where: { name: CLASS_NAME, deletedAt: null, rosterClassId: { not: null } } });
    if (!classroom) throw new Error(CLASS_NAME + ' has not been synced from the account center; run reset-unified-accounts.cjs');
    const links = await db.studentClass.findMany({
      where: { classId: classroom.id, removedAt: null, student: { deletedAt: null } },
      select: { student: { select: { studentId: true, name: true, identityId: true } } },
    });
    const byAccount = new Map(links.map((l) => [l.student.studentId, l.student]));
    const problems = [];
    if (links.length !== TARGET) problems.push(`active students ${links.length}, expected ${TARGET}`);
    if (links.some((l) => !l.student.identityId)) problems.push('some students are not linked to the account center');
    NEW_NAMES.forEach((name, i) => {
      const account = 'DEMO-' + String(33 + i).padStart(2, '0');
      if (byAccount.get(account)?.name !== name) problems.push(`${account} missing or renamed`);
    });
    console.log('class', classroom.id, 'active students', links.length, problems.length ? 'PROBLEMS: ' + problems.join('; ') : 'OK');
    if (problems.length) process.exitCode = 1;
  } finally { await db.$disconnect(); await pool.end(); }
}
main().catch(error => { console.error('Writing mock class check failed:', error.message); process.exitCode = 1; });
