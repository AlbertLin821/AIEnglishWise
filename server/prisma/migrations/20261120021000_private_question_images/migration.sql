CREATE TABLE question_image_assets (
  file_name TEXT PRIMARY KEY, exam_id INTEGER, uploaded_by INTEGER NOT NULL,
  mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX question_image_assets_exam_id_idx ON question_image_assets(exam_id);
