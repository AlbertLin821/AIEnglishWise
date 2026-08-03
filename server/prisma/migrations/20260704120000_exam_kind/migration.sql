ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'assessment';

CREATE INDEX IF NOT EXISTS "exams_kind_idx" ON "exams"("kind");
