ALTER TABLE attempts DROP CONSTRAINT "attempts_userId_fkey", ADD CONSTRAINT "attempts_userId_fkey" FOREIGN KEY("userId") REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE attempts DROP CONSTRAINT "attempts_taskId_fkey", ADD CONSTRAINT "attempts_taskId_fkey" FOREIGN KEY("taskId") REFERENCES tasks(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE recordings DROP CONSTRAINT "recordings_attemptId_fkey", ADD CONSTRAINT "recordings_attemptId_fkey" FOREIGN KEY("attemptId") REFERENCES attempts(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE scores DROP CONSTRAINT "scores_attemptId_fkey", ADD CONSTRAINT "scores_attemptId_fkey" FOREIGN KEY("attemptId") REFERENCES attempts(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE discussion_rounds DROP CONSTRAINT "discussion_rounds_runId_fkey", ADD CONSTRAINT "discussion_rounds_runId_fkey" FOREIGN KEY("runId") REFERENCES recording_runs(id) ON DELETE RESTRICT ON UPDATE CASCADE;
