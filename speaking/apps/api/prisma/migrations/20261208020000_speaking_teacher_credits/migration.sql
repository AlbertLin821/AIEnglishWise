ALTER TABLE users ADD COLUMN "speakingCredits" INTEGER NOT NULL DEFAULT 0 CHECK ("speakingCredits" >= 0);
CREATE TABLE speaking_credit_grants (
  "requestId" UUID PRIMARY KEY, "teacherId" UUID NOT NULL, "grantedBy" UUID NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE speaking_credit_uses (
  operation TEXT PRIMARY KEY, "teacherId" UUID NOT NULL, "claimId" UUID NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL, "spentAt" TIMESTAMP(3)
);
CREATE INDEX "speaking_credit_uses_teacherId_spentAt_expiresAt_idx" ON speaking_credit_uses ("teacherId", "spentAt", "expiresAt");
