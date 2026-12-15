CREATE TABLE "class_teachers" (
  "classId" UUID NOT NULL REFERENCES "speaking_classes"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "teacherId" UUID NOT NULL REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "class_teachers_pkey" PRIMARY KEY ("classId","teacherId")
);
CREATE INDEX "class_teachers_teacherId_idx" ON "class_teachers"("teacherId");
