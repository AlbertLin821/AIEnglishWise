-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "IdentityRole" AS ENUM ('ADMIN', 'TEACHER', 'STUDENT');

-- CreateTable
CREATE TABLE "identities" (
    "id" UUID NOT NULL,
    "role" "IdentityRole" NOT NULL,
    "account" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "authVersion" INTEGER NOT NULL DEFAULT 0,
    "speakingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "writingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "schoolId" UUID,
    "disabledAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schools" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "speakingDefault" BOOLEAN NOT NULL,
    "writingDefault" BOOLEAN NOT NULL,

    CONSTRAINT "schools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_teachers" (
    "schoolId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,

    CONSTRAINT "school_teachers_pkey" PRIMARY KEY ("schoolId","teacherId")
);

-- CreateTable
CREATE TABLE "roster_classes" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "speakingOverride" BOOLEAN,
    "writingOverride" BOOLEAN,
    "createdBy" UUID NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "roster_classes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roster_class_teachers" (
    "classId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "lead" BOOLEAN NOT NULL,

    CONSTRAINT "roster_class_teachers_pkey" PRIMARY KEY ("classId","teacherId")
);

-- CreateTable
CREATE TABLE "roster_class_students" (
    "classId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "removedAt" TIMESTAMPTZ(6),

    CONSTRAINT "roster_class_students_pkey" PRIMARY KEY ("classId","studentId")
);

-- CreateTable
CREATE TABLE "account_aliases" (
    "account" TEXT NOT NULL,
    "identityId" UUID NOT NULL,

    CONSTRAINT "account_aliases_pkey" PRIMARY KEY ("account")
);

-- CreateTable
CREATE TABLE "platform_links" (
    "identityId" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "localId" TEXT NOT NULL,

    CONSTRAINT "platform_links_pkey" PRIMARY KEY ("identityId","platform")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "identityId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_requests" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(6),
    "resolvedBy" UUID,

    CONSTRAINT "password_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_jobs" (
    "id" BIGSERIAL NOT NULL,
    "platform" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "refId" UUID NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMPTZ(6) NOT NULL,
    "doneAt" TIMESTAMPTZ(6),

    CONSTRAINT "sync_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "identities_account_key" ON "identities"("account");

-- CreateIndex
CREATE INDEX "identities_schoolId_idx" ON "identities"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "schools_name_key" ON "schools"("name");

-- CreateIndex
CREATE UNIQUE INDEX "schools_code_key" ON "schools"("code");

-- CreateIndex
CREATE INDEX "roster_classes_schoolId_idx" ON "roster_classes"("schoolId");

-- CreateIndex
CREATE INDEX "roster_class_teachers_teacherId_idx" ON "roster_class_teachers"("teacherId");

-- CreateIndex
CREATE INDEX "roster_class_students_studentId_idx" ON "roster_class_students"("studentId");

-- CreateIndex
CREATE INDEX "account_aliases_identityId_idx" ON "account_aliases"("identityId");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_identityId_idx" ON "refresh_tokens"("identityId");

-- CreateIndex
CREATE INDEX "password_requests_studentId_idx" ON "password_requests"("studentId");

-- CreateIndex
CREATE INDEX "sync_jobs_doneAt_nextAttemptAt_idx" ON "sync_jobs"("doneAt", "nextAttemptAt");

-- AddForeignKey
ALTER TABLE "identities" ADD CONSTRAINT "identities_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_teachers" ADD CONSTRAINT "school_teachers_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_teachers" ADD CONSTRAINT "school_teachers_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "identities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_classes" ADD CONSTRAINT "roster_classes_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_classes" ADD CONSTRAINT "roster_classes_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "identities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_class_teachers" ADD CONSTRAINT "roster_class_teachers_classId_fkey" FOREIGN KEY ("classId") REFERENCES "roster_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_class_teachers" ADD CONSTRAINT "roster_class_teachers_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "identities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_class_students" ADD CONSTRAINT "roster_class_students_classId_fkey" FOREIGN KEY ("classId") REFERENCES "roster_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_class_students" ADD CONSTRAINT "roster_class_students_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "identities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_aliases" ADD CONSTRAINT "account_aliases_identityId_fkey" FOREIGN KEY ("identityId") REFERENCES "identities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_links" ADD CONSTRAINT "platform_links_identityId_fkey" FOREIGN KEY ("identityId") REFERENCES "identities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_identityId_fkey" FOREIGN KEY ("identityId") REFERENCES "identities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_requests" ADD CONSTRAINT "password_requests_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "identities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

