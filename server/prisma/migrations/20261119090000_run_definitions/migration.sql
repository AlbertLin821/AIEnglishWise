CREATE TABLE "exam_session_definitions" (
  "session_id" INTEGER NOT NULL PRIMARY KEY,
  "version" TEXT NOT NULL DEFAULT 'writing-run-v1',
  "content" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exam_session_definitions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "exam_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
