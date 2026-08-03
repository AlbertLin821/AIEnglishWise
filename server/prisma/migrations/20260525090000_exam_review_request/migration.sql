ALTER TABLE "exam_sessions"
  ADD COLUMN IF NOT EXISTS "review_requested_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "review_resolved_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "review_status" TEXT;

CREATE INDEX IF NOT EXISTS "exam_sessions_review_requested_at_idx"
  ON "exam_sessions"("review_requested_at");
