import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { TeacherActor } from '../../auth/access';
import { PracticeActivitiesService } from '../practice-activities.service';
import { CORPUS_LIMITS, parseCorpusQuery, splitSentences, stemsOf, tokenizeWords } from './corpus-text';
import { searchRows, type CorpusSearchResult } from './corpus-search';

export type CorpusDocumentSummary = { id: number; title: string; category: string; wordCount: number; sentenceCount: number; updatedAt: Date };
export type CorpusDocumentInput = { title: string; category?: string; content: string };

type PreparedDocument = {
  title: string; category: string; content: string; wordCount: number;
  sentences: { orderNum: number; text: string; stems: string[] }[];
};

const summaryOf = (d: any): CorpusDocumentSummary => ({
  id: d.id, title: d.title, category: d.category, wordCount: d.wordCount, sentenceCount: d.sentenceCount, updatedAt: d.updatedAt,
});

@Injectable()
export class CorpusService {
  // `activities` is used by the student search added in a later task.
  constructor(private prisma: PrismaService, private activities: PracticeActivitiesService) {}

  /** Validates and splits one document before anything is written. */
  private prepare(input: CorpusDocumentInput): PreparedDocument {
    const title = (input.title ?? '').trim();
    const category = (input.category ?? '').trim();
    const content = input.content ?? '';
    if (!title) throw new BadRequestException('請輸入標題');
    if (title.length > CORPUS_LIMITS.titleChars) throw new BadRequestException(`標題不可超過 ${CORPUS_LIMITS.titleChars} 字`);
    if (category.length > CORPUS_LIMITS.categoryChars) throw new BadRequestException(`分類不可超過 ${CORPUS_LIMITS.categoryChars} 字`);
    if (content.length > CORPUS_LIMITS.documentChars) throw new BadRequestException(`內文不可超過 ${CORPUS_LIMITS.documentChars} 字元`);
    const texts = splitSentences(content);
    if (!texts.length) throw new BadRequestException('內文裡找不到英文句子，請貼上英文文章');
    const sentences = texts.map((text, orderNum) => ({ orderNum, text, stems: stemsOf(text) }));
    const wordCount = texts.reduce((sum, text) => sum + tokenizeWords(text).length, 0);
    return { title, category, content, wordCount, sentences };
  }

  private async own(actor: TeacherActor, id: number) {
    const doc = await this.prisma.corpusDocument.findFirst({ where: { id, teacherId: actor.id } });
    if (!doc) throw new NotFoundException('找不到這份語料');
    return doc;
  }

  async list(actor: TeacherActor) {
    const docs = await this.prisma.corpusDocument.findMany({
      where: { teacherId: actor.id },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, title: true, category: true, wordCount: true, sentenceCount: true, updatedAt: true },
    });
    const documents = docs.map(summaryOf);
    const categories = [...new Set(documents.map((d) => d.category).filter(Boolean))].sort();
    return { documents, totals: { documents: documents.length, words: documents.reduce((sum, d) => sum + d.wordCount, 0) }, categories };
  }

  async get(actor: TeacherActor, id: number) {
    const doc = await this.own(actor, id);
    return { ...summaryOf(doc), content: doc.content };
  }

  async create(actor: TeacherActor, input: CorpusDocumentInput): Promise<CorpusDocumentSummary> {
    const p = this.prepare(input);
    const doc = await this.prisma.$transaction(async (tx) => {
      const created = await tx.corpusDocument.create({
        data: { teacherId: actor.id, title: p.title, category: p.category, content: p.content, wordCount: p.wordCount, sentenceCount: p.sentences.length },
      });
      await tx.corpusSentence.createMany({ data: p.sentences.map((s) => ({ documentId: created.id, ...s })) });
      return created;
    });
    return summaryOf(doc);
  }

  async update(actor: TeacherActor, id: number, input: CorpusDocumentInput): Promise<CorpusDocumentSummary> {
    await this.own(actor, id);
    const p = this.prepare(input);
    const doc = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.corpusDocument.update({
        where: { id },
        data: { title: p.title, category: p.category, content: p.content, wordCount: p.wordCount, sentenceCount: p.sentences.length },
      });
      await tx.corpusSentence.deleteMany({ where: { documentId: id } });
      await tx.corpusSentence.createMany({ data: p.sentences.map((s) => ({ documentId: id, ...s })) });
      return updated;
    });
    return summaryOf(doc);
  }

  async remove(actor: TeacherActor, id: number): Promise<{ ok: true }> {
    await this.own(actor, id);
    await this.prisma.corpusDocument.delete({ where: { id } });
    return { ok: true };
  }

  teacherSearch(actor: TeacherActor, q: string): Promise<CorpusSearchResult> {
    return this.searchOwners([actor.id], q);
  }

  async searchOwners(ownerIds: number[], q: string): Promise<CorpusSearchResult> {
    const query = parseCorpusQuery(q);
    if (!query) throw new BadRequestException('請輸入 1 到 5 個英文單字（不含數字與標點）');
    if (!ownerIds.length) return searchRows([], query);
    const found = await this.prisma.corpusSentence.findMany({
      where: { document: { teacherId: { in: ownerIds } }, stems: { hasEvery: query.stems } },
      orderBy: [{ documentId: 'desc' }, { orderNum: 'asc' }],
      take: CORPUS_LIMITS.candidates + 1,
      select: { text: true, stems: true, document: { select: { title: true } } },
    });
    const rows = found.slice(0, CORPUS_LIMITS.candidates).map((r) => ({ text: r.text, stems: r.stems, title: r.document.title }));
    return searchRows(rows, query, { truncated: found.length > CORPUS_LIMITS.candidates });
  }
}
