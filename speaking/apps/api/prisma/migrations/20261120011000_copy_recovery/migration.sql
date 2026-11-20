ALTER TABLE exams ADD COLUMN "copyState" TEXT NOT NULL DEFAULT 'complete', ADD COLUMN "copyLeaseUntil" TIMESTAMP(3), ADD COLUMN "copyStagedKeys" JSONB;
