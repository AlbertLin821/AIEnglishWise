ALTER TABLE "classes" ADD COLUMN "deleted_at" TIMESTAMP(3);
ALTER TABLE "students" ADD COLUMN "deleted_at" TIMESTAMP(3), ADD COLUMN "account_key" TEXT;
UPDATE "students" SET "account_key" = "student_id";
CREATE UNIQUE INDEX "students_account_key_key" ON "students"("account_key");
DROP INDEX "students_student_id_key";
CREATE INDEX "students_student_id_idx" ON "students"("student_id");
ALTER TABLE "student_classes" ADD COLUMN "removed_at" TIMESTAMP(3);
ALTER TABLE "student_password_reset_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exam_sessions" DROP CONSTRAINT "exam_sessions_student_id_fkey";
ALTER TABLE "exam_sessions" ADD CONSTRAINT "exam_sessions_student_id_fkey"
  FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
