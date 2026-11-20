const assert = require('node:assert/strict');
// Only explicit IDs created by the calling test may be passed here.
async function deleteWritingFixtures(db, examIds) {
  assert(Array.isArray(examIds) && examIds.every(id=>Number.isInteger(id)&&id>0));
  if(!examIds.length)return;
  const [database]=await db.$queryRaw`SELECT current_database() AS name`;
  assert(database.name==='writewise_ui_development'||/^(outwise_.*test|writewise_.*test)/.test(database.name),'Fixture cleanup is limited to local development/test databases');
  const scope={session:{examId:{in:examIds}}};
  await db.$transaction(async tx=>{
    // DDL holds the table lock until commit; rollback also restores the trigger.
    await tx.$executeRawUnsafe('ALTER TABLE writing_snapshots DISABLE TRIGGER writing_version_guard');
    await tx.writingRevisionAnalysis.deleteMany({where:scope});
    await tx.answer.deleteMany({where:scope});
    await tx.writingSnapshot.deleteMany({where:scope});
    await tx.aiRevisionAttempt.deleteMany({where:scope});
    await tx.examSession.deleteMany({where:{examId:{in:examIds}}});
    await tx.exam.deleteMany({where:{id:{in:examIds}}});
    await tx.$executeRawUnsafe('ALTER TABLE writing_snapshots ENABLE TRIGGER writing_version_guard');
  });
}
async function deleteSpeakingFixtures(db, examIds) {
  assert(Array.isArray(examIds) && examIds.every(id=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id)));
  if(!examIds.length)return;
  const attempts={task:{examId:{in:examIds}}};
  await db.$transaction(async tx=>{
    await tx.speakingScoreReview.deleteMany({where:{attempt:attempts}});
    await tx.speakingAiRequest.deleteMany({where:{attempt:attempts}});
    await tx.score.deleteMany({where:{attempt:attempts}});
    await tx.recording.deleteMany({where:{attempt:attempts}});
    await tx.discussionRound.deleteMany({where:{run:{task:{examId:{in:examIds}}}}});
    await tx.attempt.deleteMany({where:attempts});
    await tx.recordingRun.deleteMany({where:{task:{examId:{in:examIds}}}});
    await tx.examSession.deleteMany({where:{examId:{in:examIds}}});
    await tx.taskAsset.deleteMany({where:{examId:{in:examIds}}});
    await tx.exam.deleteMany({where:{id:{in:examIds}}});
  });
}
module.exports={deleteWritingFixtures,deleteSpeakingFixtures};
