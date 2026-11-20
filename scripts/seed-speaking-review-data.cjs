const fs = require('node:fs');
const { createRequire } = require('node:module');
const assert = require('node:assert/strict');
process.env.DATABASE_URL = 'postgresql://speakingwise:speakingwise@127.0.0.1:5432/speakingwise_ui_review_test';
assert(new URL(process.env.DATABASE_URL).pathname === '/speakingwise_ui_review_test');
const { PrismaClient } = createRequire(require('node:path').resolve('speaking/apps/api/package.json'))('@prisma/client');
const db = new PrismaClient();
const fixture = JSON.parse(fs.readFileSync('_codex_artifacts/ui-review/speaking-completion-checks.json')).fixture;
async function main() {
  const user = await db.user.findUniqueOrThrow({ where: { email: fixture.studentEmail } });
  if (await db.attempt.count({ where: { userId: user.id, score: { model: 'ui-fixture' } } })) return;
  const source = await db.recording.findFirstOrThrow({ where: { attempt: { userId: user.id }, objectKey: { not: 'pending' } } });
  for (let index = 0; index < 52; index++) await db.attempt.create({ data: {
    userId: user.id, taskId: fixture.taskId, questionIndex: index % 2, mode: 'PRACTICE', status: 'SCORED',
    startedAt: new Date(Date.now() - (13 - Math.floor(index / 4)) * 86400000), submittedAt: new Date(),
    recordings: { create: { objectKey: source.objectKey, mimeType: source.mimeType, durationMs: 2000, sizeBytes: source.sizeBytes, status: 'TRANSCRIBED' } },
    score: { create: { overall: 45 + index % 45, dimensions: { pronunciation: 60, fluency: 60, grammar: 60, vocabulary: 60, taskResponse: 60 }, details: { provider: 'ui-fixture' }, model: 'ui-fixture', promptVersion: 'ui-preview-v1' } },
  } });
  console.log('Seeded 52 explicitly labelled UI fixture rows in the isolated review database');
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
