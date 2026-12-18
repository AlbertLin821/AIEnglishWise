-- Each published version records which classes receive it, so a class closed at publish time never gets it (additive only).
ALTER TABLE "exam_publication_versions" ADD COLUMN "class_ids" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
