ALTER TABLE "users" ADD COLUMN "accountEmail" TEXT, ADD COLUMN "archivedEmail" TEXT, ADD COLUMN "deletedAt" TIMESTAMP(3), ADD COLUMN "provisionRequestId" TEXT;
UPDATE "users" SET "accountEmail" = "email";
CREATE UNIQUE INDEX "users_accountEmail_key" ON "users"("accountEmail");
CREATE UNIQUE INDEX "users_provisionRequestId_key" ON "users"("provisionRequestId");
