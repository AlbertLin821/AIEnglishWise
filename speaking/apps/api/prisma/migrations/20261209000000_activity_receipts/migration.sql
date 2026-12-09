INSERT INTO speaking_credit_uses(operation, "teacherId", "claimId", "expiresAt", "spentAt")
SELECT DISTINCT ON (activity) activity, "teacherId", "claimId", "expiresAt", "spentAt"
FROM (
  SELECT CASE WHEN a."sessionId" IS NULL THEN 'activity:attempt:' || a.id ELSE 'activity:session:' || a."sessionId" END AS activity, c.*
  FROM speaking_credit_uses c
  LEFT JOIN speaking_ai_requests r ON c.operation = 'request:' || r.id
  JOIN attempts a ON c.operation = 'attempt:' || a.id OR a.id = r."attemptId"
  WHERE c."spentAt" IS NOT NULL
) previous ORDER BY activity, "spentAt"
ON CONFLICT DO NOTHING;

ALTER TABLE speaking_classes ADD COLUMN activity_credits integer CHECK (activity_credits >= 0);
CREATE TABLE class_activity_grants (
 request_id uuid PRIMARY KEY, class_id uuid NOT NULL REFERENCES speaking_classes(id),
 admin_id uuid NOT NULL, amount integer NOT NULL CHECK (amount > 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
