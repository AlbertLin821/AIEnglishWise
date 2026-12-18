-- Writing corpus lookup: a teacher's pasted documents and their split sentences with normalized word stems (additive only).
CREATE TABLE "corpus_documents" (
    "id" SERIAL NOT NULL,
    "teacher_id" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "content" TEXT NOT NULL,
    "word_count" INTEGER NOT NULL,
    "sentence_count" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corpus_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "corpus_sentences" (
    "id" SERIAL NOT NULL,
    "document_id" INTEGER NOT NULL,
    "order_num" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "stems" TEXT[],

    CONSTRAINT "corpus_sentences_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "corpus_documents_teacher_id_idx" ON "corpus_documents"("teacher_id");
CREATE INDEX "corpus_sentences_document_id_idx" ON "corpus_sentences"("document_id");
CREATE INDEX "corpus_sentences_stems_idx" ON "corpus_sentences" USING GIN ("stems");

ALTER TABLE "corpus_documents" ADD CONSTRAINT "corpus_documents_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "corpus_sentences" ADD CONSTRAINT "corpus_sentences_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "corpus_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
