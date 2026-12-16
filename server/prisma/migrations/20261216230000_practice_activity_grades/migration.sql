-- Scores for each activity of an adaptive practice set.
CREATE TABLE "practice_activity_grades" (
  "id" SERIAL NOT NULL,
  "session_id" INTEGER NOT NULL,
  "question_id" INTEGER NOT NULL,
  "rows" JSONB NOT NULL,
  "level" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "prompt_version" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "practice_activity_grades_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "practice_activity_grades_session_id_question_id_key" ON "practice_activity_grades"("session_id", "question_id");
ALTER TABLE "practice_activity_grades" ADD CONSTRAINT "practice_activity_grades_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "exam_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
