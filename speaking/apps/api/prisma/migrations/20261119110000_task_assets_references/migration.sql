ALTER TABLE "tasks" ADD COLUMN "teacherReference" JSONB;
CREATE TABLE "task_assets" (
  "id" UUID NOT NULL PRIMARY KEY,
  "examId" UUID NOT NULL,
  "uploadedBy" UUID NOT NULL,
  "objectKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "durationSeconds" DOUBLE PRECISION,
  "width" INTEGER,
  "height" INTEGER,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "task_assets_examId_fkey" FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "task_assets_objectKey_key" ON "task_assets"("objectKey");
CREATE INDEX "task_assets_examId_archivedAt_idx" ON "task_assets"("examId", "archivedAt");
