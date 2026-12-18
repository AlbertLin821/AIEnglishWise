-- The graded answer and the grader's corrections, kept so a class report can quote common errors.
ALTER TABLE "practice_activity_grades" ADD COLUMN "answer" TEXT;
ALTER TABLE "practice_activity_grades" ADD COLUMN "corrections" JSONB;
