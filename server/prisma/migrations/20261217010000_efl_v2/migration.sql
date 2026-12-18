CREATE TABLE "writing_baselines" (
 "student_id" INTEGER PRIMARY KEY REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "session_id" INTEGER NOT NULL,
 "question_id" INTEGER NOT NULL,
 "scores" JSONB NOT NULL,
 "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "writing_efl_trails" (
 "session_id" INTEGER NOT NULL REFERENCES "exam_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "question_id" INTEGER NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'new',
 "history" JSONB NOT NULL DEFAULT '[]',
 "lease" TEXT,
 "expires_at" TIMESTAMPTZ(6),
 PRIMARY KEY ("session_id","question_id")
);
