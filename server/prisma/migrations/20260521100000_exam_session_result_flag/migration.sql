ALTER TABLE "exam_sessions" ADD COLUMN "result_flag" TEXT;

CREATE INDEX "exam_sessions_result_flag_idx" ON "exam_sessions"("result_flag");
