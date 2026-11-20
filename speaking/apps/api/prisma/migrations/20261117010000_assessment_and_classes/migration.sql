ALTER TABLE "attempts" ADD COLUMN "questionIndex" INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX "attempts_session_question_key" ON "attempts" ("sessionId", "taskId", "questionIndex") WHERE "sessionId" IS NOT NULL;
CREATE TABLE "speaking_classes" (
  "id" UUID NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "teacherId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "speaking_classes_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "users"("id") ON DELETE CASCADE
);
CREATE INDEX "speaking_classes_teacherId_idx" ON "speaking_classes"("teacherId");
CREATE TABLE "class_members" (
  "classId" UUID NOT NULL, "userId" UUID NOT NULL, PRIMARY KEY ("classId", "userId"),
  CONSTRAINT "class_members_classId_fkey" FOREIGN KEY ("classId") REFERENCES "speaking_classes"("id") ON DELETE CASCADE,
  CONSTRAINT "class_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
);
