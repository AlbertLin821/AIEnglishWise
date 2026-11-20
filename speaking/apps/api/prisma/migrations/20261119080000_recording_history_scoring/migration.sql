ALTER TABLE "users" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
ALTER TABLE "recordings" ADD COLUMN "scoreRequestedAt" TIMESTAMP(3), ADD COLUMN "scoreRequestId" UUID,
 ADD COLUMN "scoreQueuePending" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN "processingToken" UUID, ADD COLUMN "processingLeaseUntil" TIMESTAMP(3);
CREATE UNIQUE INDEX "recordings_scoreRequestId_key" ON "recordings"("scoreRequestId");
UPDATE "recordings" SET "scoreRequestedAt" = "createdAt", "scoreRequestId" = "id"
 WHERE "error" IS NULL OR "error" NOT IN ('BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER');
