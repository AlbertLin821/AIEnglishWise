ALTER TABLE "users" ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "resetCodeHash" TEXT,
  ADD COLUMN "resetCodeExpiresAt" TIMESTAMP(3),
  ADD COLUMN "resetCodeRequestedAt" TIMESTAMP(3),
  ADD COLUMN "resetCodeAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "refresh_tokens" ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "student_password_requests" (
  "id" UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "handledAt" TIMESTAMP(3),
  "handledBy" UUID REFERENCES "users"("id") ON DELETE SET NULL
);
CREATE INDEX "student_password_requests_status_requestedAt_idx" ON "student_password_requests"("status", "requestedAt");
CREATE UNIQUE INDEX "student_password_requests_one_pending" ON "student_password_requests"("userId") WHERE "status" = 'pending';
