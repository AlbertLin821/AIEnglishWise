ALTER TABLE students ADD COLUMN feedback_language TEXT NOT NULL DEFAULT 'en-zh';
ALTER TABLE students ADD CONSTRAINT students_feedback_language_check CHECK (feedback_language IN ('en-zh','en-vi','zh-TW','en','vi'));
