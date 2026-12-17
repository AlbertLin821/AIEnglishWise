-- How many scaffolds (0-4) the student had while doing each practice activity. The pre-test has 0.
ALTER TABLE "practice_activity_grades" ADD COLUMN "scaffold_count" INTEGER NOT NULL DEFAULT 0;
