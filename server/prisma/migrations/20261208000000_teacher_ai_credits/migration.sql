ALTER TABLE teachers ADD COLUMN ai_credits INTEGER NOT NULL DEFAULT 0 CHECK (ai_credits >= 0);
CREATE TABLE teacher_credit_holds (
  id TEXT PRIMARY KEY, teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  expires_at TIMESTAMP(3) NOT NULL
);
CREATE INDEX teacher_credit_holds_teacher_id_expires_at_idx ON teacher_credit_holds(teacher_id, expires_at);
CREATE TABLE teacher_credit_grants (
  id TEXT PRIMARY KEY, teacher_id INTEGER NOT NULL, admin_id INTEGER NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0), created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE answers ADD COLUMN grading_teacher_id INTEGER;
