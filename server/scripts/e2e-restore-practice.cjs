const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { PrismaService } = require('../dist/src/prisma/prisma.service');
const url = new URL(process.env.DATABASE_URL);
assert(['localhost', '127.0.0.1'].includes(url.hostname) && /(?:_test|test_|audit)/i.test(url.pathname), 'Isolated test database required');
const file = process.env.E2E_FIXTURE_PATH || path.resolve(__dirname, '../../_codex_artifacts/full-site-audit/fixture.json');
async function main() {
  if (!fs.existsSync(file)) return;
  const fixture = JSON.parse(fs.readFileSync(file, 'utf8'));
  const db = new PrismaService();
  try {
    const result = await db.examSession.updateMany({ where: { id: fixture.practiceSessionId, studentId: fixture.studentId, examId: fixture.practiceId }, data: { status: 'in_progress', submittedAt: null } });
    console.log(`[e2e] Restored ${result.count} isolated practice fixture`);
  } finally { await db.$disconnect(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
