-- AlterTable
ALTER TABLE "identities" ADD COLUMN     "loginName" TEXT,
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "identities_loginName_key" ON "identities"("loginName");
