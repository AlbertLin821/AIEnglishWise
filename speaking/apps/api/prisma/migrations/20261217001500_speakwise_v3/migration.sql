ALTER TABLE "scores" ALTER COLUMN "overall" DROP NOT NULL;
CREATE TABLE "speaking_baselines" (
  "userId" uuid PRIMARY KEY,
  "attemptId" uuid NOT NULL UNIQUE,
  "scores" jsonb NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "attempts_speakwise_turns_idx" ON "attempts" ("userId", "taskId", "questionIndex", "startedAt" DESC) WHERE "mode" = 'PRACTICE';
