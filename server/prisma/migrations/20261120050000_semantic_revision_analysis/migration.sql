CREATE TABLE writing_revision_analyses (
 id UUID PRIMARY KEY, session_id INTEGER NOT NULL REFERENCES exam_sessions(id) ON DELETE RESTRICT,
 question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
 requested_by INTEGER NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
 from_key TEXT NOT NULL, to_key TEXT NOT NULL, locale TEXT NOT NULL, input_hash TEXT NOT NULL,
 from_content TEXT NOT NULL, to_content TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', model TEXT,
 embedding_model TEXT, prompt_version TEXT NOT NULL, result JSONB, error_code TEXT, lease_until TIMESTAMP(3),
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP(3) NOT NULL
);
CREATE INDEX writing_revision_analyses_session_id_question_id_idx ON writing_revision_analyses(session_id,question_id);
