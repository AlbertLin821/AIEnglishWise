ALTER TABLE exam_sessions ADD COLUMN activity_graded_at timestamptz;
UPDATE exam_sessions s SET activity_graded_at=COALESCE(s.submitted_at, now())
WHERE s.status='graded' AND EXISTS (SELECT 1 FROM answers a WHERE a.session_id=s.id AND a.ai_score IS NOT NULL
 AND a.ai_model NOT IN ('system','ai_queued','ai_grading','pending_review','manual'));
ALTER TABLE writing_activity_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_activity_grants ENABLE ROW LEVEL SECURITY;
