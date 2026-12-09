ALTER TABLE attempts ADD COLUMN "practiceActivityId" uuid REFERENCES exam_sessions(id);
CREATE INDEX "attempts_practiceActivityId_idx" ON attempts("practiceActivityId");
