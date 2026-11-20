ALTER TABLE "speaking_classes" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "class_members" ADD COLUMN "removedAt" TIMESTAMP(3);
