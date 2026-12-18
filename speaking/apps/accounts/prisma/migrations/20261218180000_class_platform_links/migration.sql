-- CreateTable
CREATE TABLE "class_platform_links" (
    "classId" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "localId" TEXT NOT NULL,

    CONSTRAINT "class_platform_links_pkey" PRIMARY KEY ("classId","platform")
);

-- AddForeignKey
ALTER TABLE "class_platform_links" ADD CONSTRAINT "class_platform_links_classId_fkey" FOREIGN KEY ("classId") REFERENCES "roster_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
