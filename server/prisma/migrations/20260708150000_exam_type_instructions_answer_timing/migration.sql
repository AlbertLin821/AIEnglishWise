-- AlterTable
ALTER TABLE "exams" ADD COLUMN "type_instructions" JSONB;

-- AlterTable
ALTER TABLE "answers" ADD COLUMN "time_spent_seconds" INTEGER;
