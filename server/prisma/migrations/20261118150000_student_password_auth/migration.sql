ALTER TABLE "teachers" ADD COLUMN "auth_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "reset_requested_at" TIMESTAMP(3),
  ADD COLUMN "reset_attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "students" ADD COLUMN "password_hash" TEXT,
  ADD COLUMN "auth_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "password_changed_at" TIMESTAMP(3);
UPDATE "teachers" SET "reset_password_token" = NULL, "reset_password_expires" = NULL;

CREATE TABLE "student_password_reset_requests" (
  "id" SERIAL PRIMARY KEY,
  "student_id" INTEGER NOT NULL REFERENCES "students"("id") ON DELETE RESTRICT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "handled_at" TIMESTAMP(3),
  "handled_by" INTEGER REFERENCES "teachers"("id") ON DELETE SET NULL
);
CREATE INDEX "student_password_reset_requests_status_requested_at_idx"
  ON "student_password_reset_requests"("status", "requested_at");
CREATE INDEX "student_password_reset_requests_student_id_idx"
  ON "student_password_reset_requests"("student_id");
CREATE UNIQUE INDEX "student_password_reset_requests_one_pending"
  ON "student_password_reset_requests"("student_id") WHERE "status" = 'pending';
