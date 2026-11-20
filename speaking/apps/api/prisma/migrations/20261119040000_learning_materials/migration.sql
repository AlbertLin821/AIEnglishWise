CREATE TABLE "task_learning_materials" (
 "taskId" UUID PRIMARY KEY REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "exampleZh" TEXT NOT NULL DEFAULT '', "explanations" JSONB NOT NULL DEFAULT '[]',
 "audioKey" TEXT, "audioMime" TEXT, "audioName" TEXT,
 "version" INTEGER NOT NULL DEFAULT 1, "updatedAt" TIMESTAMP(3) NOT NULL
);
