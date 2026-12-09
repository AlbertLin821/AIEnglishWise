ALTER TABLE ai_revision_attempts DROP CONSTRAINT ai_revision_attempts_round_check;
ALTER TABLE ai_revision_attempts ADD CONSTRAINT ai_revision_attempts_round_check CHECK (round BETWEEN 1 AND 3) NOT VALID;
CREATE INDEX ai_revision_attempts_activity_status_idx ON ai_revision_attempts(session_id, status);
