ALTER TABLE "exam_sessions" ADD COLUMN "classId" UUID, ADD COLUMN "publicationSnapshot" JSONB;
ALTER TABLE "attempts" ADD COLUMN "classId" UUID;
CREATE INDEX "attempts_classId_startedAt_idx" ON "attempts"("classId", "startedAt");
CREATE TABLE "exam_publications" (
  "id" UUID NOT NULL PRIMARY KEY,
  "classId" UUID NOT NULL REFERENCES "speaking_classes"("id") ON DELETE CASCADE,
  "examId" UUID NOT NULL REFERENCES "exams"("id") ON DELETE CASCADE,
  "maxRuns" INTEGER NOT NULL DEFAULT 1 CHECK ("maxRuns" BETWEEN 1 AND 100),
  "feedbackLocale" "Locale", "active" BOOLEAN NOT NULL DEFAULT true, "snapshot" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "exam_publications_classId_examId_key" ON "exam_publications"("classId", "examId");
