CREATE TABLE writing_activity_charges (
  session_id integer PRIMARY KEY REFERENCES exam_sessions(id) ON DELETE CASCADE,
  teacher_id integer NOT NULL REFERENCES teachers(id),
  charged_at timestamptz NOT NULL DEFAULT now()
);
-- Grandfather existing successful work; never debit historical balances again.
INSERT INTO writing_activity_charges(session_id, teacher_id)
SELECT s.id, e.created_by FROM exam_sessions s JOIN exams e ON e.id=s.exam_id
WHERE EXISTS (SELECT 1 FROM ai_revision_attempts r WHERE r.session_id=s.id AND r.status='succeeded')
   OR EXISTS (SELECT 1 FROM answers a WHERE a.session_id=s.id AND a.ai_score IS NOT NULL AND a.ai_model NOT IN ('ai_queued','ai_grading','pending_review','manual'))
ON CONFLICT DO NOTHING;

ALTER TABLE classes ADD COLUMN activity_credits integer CHECK (activity_credits >= 0);
CREATE TABLE class_activity_grants (
 request_id uuid PRIMARY KEY, class_id integer NOT NULL REFERENCES classes(id),
 admin_id integer NOT NULL, amount integer NOT NULL CHECK (amount > 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
