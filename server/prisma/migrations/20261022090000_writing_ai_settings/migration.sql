ALTER TABLE "exams" ADD COLUMN "ai_settings" JSONB;
ALTER TABLE "exam_sessions" ADD COLUMN "ai_settings_snapshot" JSONB,
  ADD COLUMN "overall_feedback_vi" TEXT;
CREATE TABLE "ai_revision_attempts" (
  "id" SERIAL PRIMARY KEY,
  "session_id" INTEGER NOT NULL REFERENCES "exam_sessions"("id") ON DELETE CASCADE,
  "question_id" INTEGER NOT NULL REFERENCES "questions"("id") ON DELETE CASCADE,
  "request_id" TEXT NOT NULL,
  "round" INTEGER NOT NULL CHECK ("round" BETWEEN 1 AND 2),
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'succeeded', 'failed')),
  "input_content" TEXT NOT NULL,
  "prompt_snapshot" TEXT NOT NULL,
  "feedback" TEXT,
  "model" TEXT,
  "usage_log_id" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "ai_revision_attempts_session_id_question_id_request_id_key"
  ON "ai_revision_attempts"("session_id", "question_id", "request_id");
CREATE INDEX "ai_revision_attempts_session_id_question_id_status_idx"
  ON "ai_revision_attempts"("session_id", "question_id", "status");
CREATE UNIQUE INDEX "ai_revision_attempts_active_round_key"
  ON "ai_revision_attempts"("session_id", "question_id", "round") WHERE "status" IN ('pending', 'succeeded');
ALTER TABLE "ai_revision_attempts" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF to_regrole('anon') IS NOT NULL THEN
    REVOKE ALL PRIVILEGES ON TABLE "ai_revision_attempts" FROM anon;
  END IF;
  IF to_regrole('authenticated') IS NOT NULL THEN
    REVOKE ALL PRIVILEGES ON TABLE "ai_revision_attempts" FROM authenticated;
  END IF;
END
$$;
