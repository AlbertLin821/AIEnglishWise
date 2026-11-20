ALTER TABLE "exam_sessions" ADD COLUMN "class_id" INTEGER;
CREATE INDEX "exam_sessions_class_id_exam_id_idx" ON "exam_sessions"("class_id", "exam_id");
