ALTER TABLE "teachers" ADD COLUMN "provision_request_id" TEXT;
CREATE UNIQUE INDEX "teachers_provision_request_id_key" ON "teachers"("provision_request_id");
CREATE TABLE "legacy_role_migrations" (
 "teacher_id" INTEGER PRIMARY KEY, "previous_role" TEXT NOT NULL,
 "disabled_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "legacy_role_migrations" ("teacher_id", "previous_role")
 SELECT "id", "role" FROM "teachers" WHERE "role" NOT IN ('admin', 'teacher', 'disabled');
UPDATE "teachers" SET "role" = 'disabled', "auth_version" = "auth_version" + 1
 WHERE "role" NOT IN ('admin', 'teacher', 'disabled');
