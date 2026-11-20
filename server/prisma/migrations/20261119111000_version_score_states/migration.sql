-- Queue and failure placeholders may retain an earlier answer score; do not present it as a new grade.
CREATE FUNCTION mask_unfinished_writing_version_score() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.server_recorded AND NEW.recorded_model IN ('pending_review','ai_queued','ai_grading') THEN
    NEW.recorded_score := NULL;
    NEW.recorded_writing_score := NULL;
    NEW.recorded_rubric := NULL;
    NEW.snapshot_type := 'server:score_unavailable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER writing_version_mask BEFORE INSERT ON writing_snapshots
  FOR EACH ROW EXECUTE FUNCTION mask_unfinished_writing_version_score();
