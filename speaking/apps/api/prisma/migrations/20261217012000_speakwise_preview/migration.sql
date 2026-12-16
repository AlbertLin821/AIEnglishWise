CREATE TABLE "speaking_previews" (
  "userId" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "taskId" uuid NOT NULL REFERENCES "tasks" ("id") ON DELETE CASCADE,
  "questionIndex" integer NOT NULL,
  "questionVersion" text NOT NULL,
  "plan" jsonb NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId", "taskId", "questionIndex", "questionVersion")
);
