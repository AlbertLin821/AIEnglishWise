CREATE TABLE discussion_rounds (
  id UUID PRIMARY KEY, "runId" UUID NOT NULL REFERENCES recording_runs(id) ON DELETE CASCADE,
  "requestId" UUID NOT NULL, index INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  "inputHash" TEXT NOT NULL, "studentEndMs" INTEGER NOT NULL, "audioEndMs" INTEGER NOT NULL,
  "studentAudioKey" TEXT, "studentMime" TEXT, "studentText" TEXT, "transcriptProvider" TEXT,
  question TEXT, source TEXT NOT NULL DEFAULT 'ai', "examinerAudioKey" TEXT, "examinerMime" TEXT,
  model TEXT, "promptVersion" TEXT, "errorCode" TEXT, retries INTEGER NOT NULL DEFAULT 0, "ttsAttempts" INTEGER NOT NULL DEFAULT 0,
  "leaseUntil" TIMESTAMP(3), "playRequestId" UUID, "playCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE("runId","requestId"), UNIQUE("runId",index)
);
