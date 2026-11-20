CREATE TABLE "question_learning_materials" (
 "question_id" INTEGER PRIMARY KEY REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "example_zh" TEXT NOT NULL DEFAULT '', "explanations" JSONB NOT NULL DEFAULT '[]',
 "version" INTEGER NOT NULL DEFAULT 1, "updated_at" TIMESTAMP(3) NOT NULL
);
