CREATE TABLE IF NOT EXISTS "writing_snapshots" (
  "id" SERIAL PRIMARY KEY,
  "session_id" INTEGER NOT NULL,
  "question_id" INTEGER NOT NULL,
  "content" TEXT,
  "word_count" INTEGER,
  "writing_duration_seconds" INTEGER,
  "snapshot_type" TEXT NOT NULL DEFAULT 'interval',
  "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "writing_snapshots_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "exam_sessions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "writing_snapshots_question_id_fkey"
    FOREIGN KEY ("question_id") REFERENCES "questions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "writing_snapshots_session_id_captured_at_idx"
  ON "writing_snapshots"("session_id", "captured_at");

CREATE INDEX IF NOT EXISTS "writing_snapshots_session_id_question_id_captured_at_idx"
  ON "writing_snapshots"("session_id", "question_id", "captured_at");

CREATE TABLE IF NOT EXISTS "writing_events" (
  "id" SERIAL PRIMARY KEY,
  "session_id" INTEGER NOT NULL,
  "question_id" INTEGER,
  "event_type" TEXT NOT NULL,
  "payload" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "writing_events_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "exam_sessions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "writing_events_question_id_fkey"
    FOREIGN KEY ("question_id") REFERENCES "questions"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "writing_events_session_id_created_at_idx"
  ON "writing_events"("session_id", "created_at");

CREATE INDEX IF NOT EXISTS "writing_events_session_id_event_type_idx"
  ON "writing_events"("session_id", "event_type");

CREATE INDEX IF NOT EXISTS "writing_events_question_id_created_at_idx"
  ON "writing_events"("question_id", "created_at");

CREATE TABLE IF NOT EXISTS "ai_usage_logs" (
  "id" SERIAL PRIMARY KEY,
  "session_id" INTEGER NOT NULL,
  "question_id" INTEGER,
  "feature_type" TEXT NOT NULL,
  "input_content" TEXT,
  "ai_response" TEXT,
  "adopted" BOOLEAN,
  "student_text_before" TEXT,
  "student_text_after" TEXT,
  "adopted_changes" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "adopted_at" TIMESTAMP(3),
  CONSTRAINT "ai_usage_logs_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "exam_sessions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ai_usage_logs_question_id_fkey"
    FOREIGN KEY ("question_id") REFERENCES "questions"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ai_usage_logs_session_id_created_at_idx"
  ON "ai_usage_logs"("session_id", "created_at");

CREATE INDEX IF NOT EXISTS "ai_usage_logs_session_id_feature_type_idx"
  ON "ai_usage_logs"("session_id", "feature_type");

CREATE INDEX IF NOT EXISTS "ai_usage_logs_question_id_created_at_idx"
  ON "ai_usage_logs"("question_id", "created_at");
