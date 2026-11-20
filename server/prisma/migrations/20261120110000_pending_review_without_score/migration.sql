-- Failed AI grading is unscored; genuine system and teacher zero scores are retained.
UPDATE answers SET ai_score = NULL, writing_score = NULL, cefr_level = NULL, rubric_subscores = NULL
WHERE ai_model IN ('pending_review', 'ai_queued', 'ai_grading');
