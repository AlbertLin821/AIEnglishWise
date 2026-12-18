-- Account center bridge: local rows map to account-center identities and roster classes (additive only).
ALTER TABLE "teachers"
  ADD COLUMN "identity_id" TEXT,
  ADD COLUMN "identity_auth_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "platform_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "platform_read_only" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "teachers_identity_id_key" ON "teachers"("identity_id");

ALTER TABLE "students"
  ADD COLUMN "identity_id" TEXT,
  ADD COLUMN "identity_auth_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "platform_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "platform_read_only" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "students_identity_id_key" ON "students"("identity_id");

ALTER TABLE "classes"
  ADD COLUMN "roster_class_id" TEXT,
  ADD COLUMN "platform_enabled" BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX "classes_roster_class_id_key" ON "classes"("roster_class_id");
