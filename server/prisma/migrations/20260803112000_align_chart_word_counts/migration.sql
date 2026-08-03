-- Keep the displayed and AI-scored word-count range aligned with explicit
-- Directions on the existing chart-writing tasks.
UPDATE "questions"
SET "content_json" = jsonb_set(
  "content_json",
  '{suggestedWordCount}',
  to_jsonb(
    CASE
      WHEN "content_json"->>'directionsHtml' ~* '70[–-]100 words' THEN '70–100'
      WHEN "content_json"->>'directionsHtml' ~* '100[–-]130 words' THEN '100–130'
    END
  ),
  true
)
WHERE "type" = 'paragraph_writing'
  AND jsonb_typeof("content_json") = 'object'
  AND (
    "content_json"->>'directionsHtml' ~* '70[–-]100 words'
    OR "content_json"->>'directionsHtml' ~* '100[–-]130 words'
  );
