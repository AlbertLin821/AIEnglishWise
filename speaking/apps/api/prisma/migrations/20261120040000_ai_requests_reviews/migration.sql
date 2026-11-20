ALTER TABLE tasks ADD COLUMN "aiSettings" JSONB NOT NULL DEFAULT '{}';
CREATE TABLE speaking_ai_requests (
 id UUID PRIMARY KEY, "attemptId" UUID NOT NULL REFERENCES attempts(id) ON DELETE RESTRICT,
 kind TEXT NOT NULL, "limitSnapshot" INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
 "resultJson" JSONB, "errorCode" TEXT, "leaseUntil" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX speaking_ai_requests_attempt_kind_idx ON speaking_ai_requests("attemptId",kind);
CREATE TABLE speaking_score_reviews (
 id UUID PRIMARY KEY, "attemptId" UUID NOT NULL REFERENCES attempts(id) ON DELETE RESTRICT,
 "reviewerId" UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT, "requestId" UUID NOT NULL UNIQUE,
 "scoreId" UUID REFERENCES scores(id) ON DELETE RESTRICT, "dimensions" JSONB NOT NULL, overall DOUBLE PRECISION NOT NULL,
 reason TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
