ALTER TABLE exams ADD COLUMN "classId" UUID, ADD COLUMN "createdBy" UUID,
  ADD COLUMN "schoolName" TEXT NOT NULL DEFAULT '', ADD COLUMN "folderName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "sourceExamId" UUID, ADD COLUMN "copyRequestId" UUID, ADD COLUMN "archivedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX exams_copyRequestId_key ON exams("copyRequestId");
CREATE INDEX exams_classId_archivedAt_idx ON exams("classId","archivedAt");
ALTER TABLE exams ADD CONSTRAINT exams_classId_fkey FOREIGN KEY ("classId") REFERENCES speaking_classes(id) ON DELETE RESTRICT ON UPDATE CASCADE;
