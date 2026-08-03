-- These tables are accessed only through the NestJS API. The API connects as
-- the database owner/bypass-RLS role, so browser-facing Supabase roles should
-- not have direct table access.
ALTER TABLE "ai_usage_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "student_classes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "writing_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "writing_snapshots" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF to_regrole('anon') IS NOT NULL THEN
    REVOKE ALL PRIVILEGES ON TABLE
      "ai_usage_logs",
      "announcements",
      "student_classes",
      "writing_events",
      "writing_snapshots"
    FROM anon;
  END IF;

  IF to_regrole('authenticated') IS NOT NULL THEN
    REVOKE ALL PRIVILEGES ON TABLE
      "ai_usage_logs",
      "announcements",
      "student_classes",
      "writing_events",
      "writing_snapshots"
    FROM authenticated;
  END IF;
END
$$;
