-- Reconstruct only reasons explicitly recorded by the submitting browser.
UPDATE exam_sessions AS session
SET submission_reason = (
  SELECT CASE WHEN event.payload->>'autoSubmitted' = 'true' THEN 'timeout' ELSE 'manual' END
  FROM writing_events AS event
  WHERE event.session_id = session.id
    AND event.event_type = 'final_edit_before_submit'
    AND event.payload->>'autoSubmitted' IN ('true', 'false')
  ORDER BY event.id DESC LIMIT 1
)
WHERE session.submitted_at IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM writing_events AS event
    WHERE event.session_id = session.id
      AND event.event_type = 'final_edit_before_submit'
      AND event.payload->>'autoSubmitted' IN ('true', 'false')
  );
