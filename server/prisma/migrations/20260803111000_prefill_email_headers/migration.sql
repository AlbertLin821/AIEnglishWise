-- Backfill the current Email Writing tasks with fixed headers. Existing
-- teacher-supplied values are preserved.
WITH email_defaults(pattern, email_to, email_subject) AS (
  VALUES
    ('%checked your midterm grade online%', 'Professor', 'Question about my midterm grade'),
    ('%group project for a general education course%', 'groupmembers@example.edu', 'Meeting about our group project'),
    ('%required course through the online course registration system%', 'Academic Affairs Office', 'Required course registration error')
)
UPDATE "questions" AS q
SET "content_json" = jsonb_set(
  jsonb_set(
    CASE
      WHEN jsonb_typeof(q."content_json") = 'object' THEN q."content_json"
      ELSE '{}'::jsonb
    END,
    '{emailTo}',
    to_jsonb(COALESCE(NULLIF(q."content_json"->>'emailTo', ''), d.email_to)),
    true
  ),
  '{emailSubject}',
  to_jsonb(COALESCE(NULLIF(q."content_json"->>'emailSubject', ''), d.email_subject)),
  true
)
FROM email_defaults AS d
WHERE q."type" = 'email_writing'
  AND q."content" ILIKE d.pattern
  AND (
    NULLIF(q."content_json"->>'emailTo', '') IS NULL
    OR NULLIF(q."content_json"->>'emailSubject', '') IS NULL
  );
