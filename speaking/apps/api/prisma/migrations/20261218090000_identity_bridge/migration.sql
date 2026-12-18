-- Account center bridge: map local users and classes to account-center identities and roster classes.
ALTER TABLE "users" ADD COLUMN "identityId" UUID,
ADD COLUMN "identityAuthVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "platformEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "platformReadOnly" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "speaking_classes" ADD COLUMN "rosterClassId" UUID,
ADD COLUMN "platformEnabled" BOOLEAN NOT NULL DEFAULT true;

CREATE UNIQUE INDEX "users_identityId_key" ON "users"("identityId");
CREATE UNIQUE INDEX "speaking_classes_rosterClassId_key" ON "speaking_classes"("rosterClassId");
