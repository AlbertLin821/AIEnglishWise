ALTER TABLE "questions"
  ADD COLUMN IF NOT EXISTS "content_html" TEXT,
  ADD COLUMN IF NOT EXISTS "content_json" JSONB;
