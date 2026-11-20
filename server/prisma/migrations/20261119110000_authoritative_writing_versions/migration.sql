BEGIN;

ALTER TABLE writing_snapshots
  ADD COLUMN server_recorded BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN server_event_key TEXT,
  ADD COLUMN recorded_score DECIMAL(5,2),
  ADD COLUMN recorded_writing_score DECIMAL(4,2),
  ADD COLUMN recorded_feedback TEXT,
  ADD COLUMN recorded_model TEXT,
  ADD COLUMN recorded_rubric JSONB;
CREATE UNIQUE INDEX writing_snapshots_server_event_key_key ON writing_snapshots(server_event_key);

-- Browser telemetry remains unsealed. Only nested server-operation triggers can seal a version.
CREATE FUNCTION guard_server_writing_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.server_recorded AND pg_trigger_depth() <= 1 THEN
      RAISE EXCEPTION 'Server writing versions are append-only' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.server_recorded OR NEW.server_recorded) THEN
    RAISE EXCEPTION 'Server writing versions are append-only' USING ERRCODE = '23514';
  END IF;
  IF NEW.server_recorded AND pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'Server writing versions require a server operation' USING ERRCODE = '23514';
  END IF;
  IF NOT NEW.server_recorded AND (NEW.server_event_key IS NOT NULL OR NEW.recorded_score IS NOT NULL
    OR NEW.recorded_writing_score IS NOT NULL OR NEW.recorded_feedback IS NOT NULL
    OR NEW.recorded_model IS NOT NULL OR NEW.recorded_rubric IS NOT NULL) THEN
    RAISE EXCEPTION 'Browser telemetry cannot supply server metadata' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER writing_version_guard BEFORE INSERT OR UPDATE OR DELETE ON writing_snapshots
  FOR EACH ROW EXECUTE FUNCTION guard_server_writing_version();

CREATE FUNCTION capture_answer_writing_version() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE changed_text BOOLEAN; changed_score BOOLEAN; source TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM questions WHERE id = NEW.question_id AND type IN
    ('essay','general_paragraph_writing','essay_writing','paragraph_writing','email_writing','academic_discussion')) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    changed_text := true;
    changed_score := NEW.ai_score IS NOT NULL OR NEW.ai_feedback IS NOT NULL OR NEW.ai_model IS NOT NULL;
  ELSE
    changed_text := NEW.content IS DISTINCT FROM OLD.content;
    changed_score := ROW(NEW.ai_score,NEW.writing_score,NEW.ai_feedback,NEW.ai_model,NEW.rubric_subscores)
      IS DISTINCT FROM ROW(OLD.ai_score,OLD.writing_score,OLD.ai_feedback,OLD.ai_model,OLD.rubric_subscores);
  END IF;
  IF NOT changed_text AND NOT changed_score THEN RETURN NEW; END IF;
  source := CASE WHEN changed_score THEN CASE WHEN NEW.ai_model = 'pending_review' THEN 'server:score_unavailable' ELSE 'server:score' END ELSE 'server:save' END;
  INSERT INTO writing_snapshots(session_id,question_id,content,word_count,snapshot_type,captured_at,server_recorded,
    recorded_score,recorded_writing_score,recorded_feedback,recorded_model,recorded_rubric)
  VALUES(NEW.session_id,NEW.question_id,NEW.content,NEW.word_count,source,clock_timestamp(),true,
    CASE WHEN changed_score AND NEW.ai_model IS DISTINCT FROM 'pending_review' THEN NEW.ai_score END,
    CASE WHEN changed_score AND NEW.ai_model IS DISTINCT FROM 'pending_review' THEN NEW.writing_score END,
    CASE WHEN changed_score THEN NEW.ai_feedback END,CASE WHEN changed_score THEN NEW.ai_model END,
    CASE WHEN changed_score THEN NEW.rubric_subscores END);
  RETURN NEW;
END $$;
CREATE TRIGGER answer_writing_version AFTER INSERT OR UPDATE ON answers
  FOR EACH ROW EXECUTE FUNCTION capture_answer_writing_version();

CREATE FUNCTION capture_submit_writing_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'submitted' AND OLD.status IS DISTINCT FROM 'submitted' THEN
    INSERT INTO writing_snapshots(session_id,question_id,content,word_count,snapshot_type,captured_at,server_recorded,server_event_key)
    SELECT a.session_id,a.question_id,a.content,a.word_count,'server:submit',clock_timestamp(),true,
      'submit:' || NEW.id || ':' || a.id FROM answers a JOIN questions q ON q.id=a.question_id
    WHERE a.session_id=NEW.id AND q.type IN ('essay','general_paragraph_writing','essay_writing','paragraph_writing','email_writing','academic_discussion')
    ON CONFLICT(server_event_key) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER submit_writing_version AFTER UPDATE ON exam_sessions
  FOR EACH ROW EXECUTE FUNCTION capture_submit_writing_version();

CREATE FUNCTION capture_revision_writing_version() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source TEXT; event_key TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN source := 'server:ai_request'; event_key := 'request:' || NEW.id;
  ELSIF NEW.status = 'succeeded' AND OLD.status IS DISTINCT FROM 'succeeded' THEN
    source := 'server:ai_feedback'; event_key := 'feedback:' || NEW.id;
  ELSE RETURN NEW; END IF;
  INSERT INTO writing_snapshots(session_id,question_id,content,snapshot_type,captured_at,server_recorded,server_event_key,recorded_feedback,recorded_model)
  VALUES(NEW.session_id,NEW.question_id,NEW.input_content,source,clock_timestamp(),true,event_key,
    CASE WHEN NEW.status='succeeded' THEN NEW.feedback END,NEW.model)
  ON CONFLICT(server_event_key) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER revision_writing_version AFTER INSERT OR UPDATE ON ai_revision_attempts
  FOR EACH ROW EXECUTE FUNCTION capture_revision_writing_version();

CREATE FUNCTION capture_adopt_writing_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.adopted IS TRUE AND OLD.adopted IS DISTINCT FROM true AND EXISTS
    (SELECT 1 FROM ai_revision_attempts WHERE usage_log_id=NEW.id AND status='succeeded'
      AND session_id=NEW.session_id AND question_id=NEW.question_id) THEN
    INSERT INTO writing_snapshots(session_id,question_id,content,snapshot_type,captured_at,server_recorded,server_event_key,recorded_feedback)
    VALUES(NEW.session_id,NEW.question_id,NEW.student_text_after,'server:adopt',clock_timestamp(),true,'adopt:' || NEW.id,NEW.ai_response)
    ON CONFLICT(server_event_key) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER adopt_writing_version AFTER UPDATE ON ai_usage_logs
  FOR EACH ROW EXECUTE FUNCTION capture_adopt_writing_version();

COMMIT;
