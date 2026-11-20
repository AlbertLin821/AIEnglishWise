ALTER TABLE "exams" ADD COLUMN "max_runs" INTEGER NOT NULL DEFAULT 1 CHECK ("max_runs" BETWEEN 1 AND 100);
ALTER TABLE "exam_sessions" ADD COLUMN "attempt_no" INTEGER NOT NULL DEFAULT 1, ADD COLUMN "start_request_id" UUID;
DROP INDEX "exam_sessions_student_id_exam_id_key";
CREATE UNIQUE INDEX "exam_sessions_student_id_exam_id_attempt_no_key" ON "exam_sessions"("student_id", "exam_id", "attempt_no");
CREATE UNIQUE INDEX "exam_sessions_start_request_id_key" ON "exam_sessions"("start_request_id");
