-- AlterTable
ALTER TABLE "answers" ADD COLUMN IF NOT EXISTS "rubric_subscores" JSONB;
