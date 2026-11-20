ALTER TABLE "attempts" ADD COLUMN "promptSnapshot" TEXT;
DROP INDEX "attempts_session_question_key";
CREATE UNIQUE INDEX "attempts_session_question_key" ON "attempts"("sessionId", "taskId", "questionIndex");
