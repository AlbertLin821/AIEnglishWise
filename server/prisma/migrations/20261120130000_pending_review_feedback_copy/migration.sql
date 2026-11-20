-- Replace obsolete placeholder-score wording only on ungraded AI failures.
UPDATE answers
SET ai_feedback = 'AI 暫時無法批改，已交由老師複閱。'
WHERE ai_model = 'pending_review'
  AND ai_feedback LIKE '%暫以 0 分記錄%';
