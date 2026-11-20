ALTER TABLE exams ADD COLUMN school_name TEXT NOT NULL DEFAULT '', ADD COLUMN folder_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN source_exam_id INTEGER, ADD COLUMN copy_request_id UUID, ADD COLUMN published_version INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX exams_copy_request_id_key ON exams(copy_request_id);
CREATE TABLE exam_publication_versions (
  id SERIAL PRIMARY KEY, exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  version INTEGER NOT NULL, content JSONB NOT NULL, created_by INTEGER NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(exam_id,version)
);
