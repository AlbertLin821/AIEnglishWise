CREATE TABLE "recording_runs" (
 "id" UUID PRIMARY KEY, "userId" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
 "taskId" UUID NOT NULL REFERENCES "tasks"("id") ON DELETE RESTRICT,
 "questionIndex" INTEGER NOT NULL, "mode" "Mode" NOT NULL, "sessionId" UUID,
 "quotaKey" TEXT NOT NULL, "limitSnapshot" INTEGER NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'RESERVED', "reason" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" TIMESTAMP(3) NOT NULL,
 "startedAt" TIMESTAMP(3), "stoppedAt" TIMESTAMP(3), "refundedAt" TIMESTAMP(3),
 "durationMs" INTEGER NOT NULL DEFAULT 0, "signalPeak" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "budgetMs" INTEGER, "role" TEXT NOT NULL DEFAULT 'WAITING', "roleStartedAt" TIMESTAMP(3),
 "studentMs" INTEGER NOT NULL DEFAULT 0, "examinerMs" INTEGER NOT NULL DEFAULT 0,
 "waitingMs" INTEGER NOT NULL DEFAULT 0, "version" INTEGER NOT NULL DEFAULT 0,
 "events" JSONB NOT NULL DEFAULT '[]', "uploadHash" TEXT, "uploadLeaseUntil" TIMESTAMP(3), "queuePending" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "recording_runs_userId_quotaKey_idx" ON "recording_runs"("userId", "quotaKey");
ALTER TABLE "attempts" ADD COLUMN "recordingRunId" UUID;
CREATE UNIQUE INDEX "attempts_recordingRunId_key" ON "attempts"("recordingRunId");
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_recordingRunId_fkey" FOREIGN KEY ("recordingRunId") REFERENCES "recording_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
