import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { TeacherActor } from '../../auth/access';
import { runDefinition } from '../../exams/run-definition';
import { ENGLISH, isEfl } from '../efl-model';
import { PracticeActivitiesService } from '../practice-activities.service';
import { CORPUS_LIMITS, parseCorpusQuery, splitSentences, stemsOf, tokenizeWords } from './corpus-text';
import { WRITING_TASK_EVENTS } from '../writing-telemetry.events';
import { corpusAvailable, corpusOwnerIds } from './corpus-access';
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
  private readonly logger = new Logger(CorpusService.name);

  constructor(private prisma: PrismaService, private activities: PracticeActivitiesService) {}

  /** Validates and splits one document before anything is written. */
  private prepare(input: CorpusDocumentInput): PreparedDocument {
    // PostgreSQL text columns refuse NUL characters (for example a UTF-16 file read as UTF-8), so they are dropped first.
    const dropNul = (value: string | undefined) => (value ?? '').replace(/\u0000/g, '');
    const title = dropNul(input.title).trim();
    const category = dropNul(input.category).trim();
    const content = dropNul(input.content);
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

  /** Student lookup from the writing room; every rule that can switch the corpus off is checked here, not in the client. */
  async studentSearch(sessionId: number, studentId: number, questionId: number, q: string): Promise<CorpusSearchResult> {
    const session = await this.prisma.examSession.findUnique({ where: { id: sessionId }, include: { exam: true } });
    if (!session) throw new NotFoundException('找不到這份作答');
    if (session.studentId !== studentId) throw new ForbiddenException('不能使用別人的作答');
    if (session.status !== 'in_progress') throw new ForbiddenException('作答已結束，不能使用語料庫');
    // The teacher may have edited or republished the set since the student started.
    const saved = await runDefinition(this.prisma, sessionId);
    const run = saved ? { ...session, exam: { ...session.exam, ...saved.exam } } : session;
    if (run.exam.kind !== 'practice' || isEfl(run.aiSettingsSnapshot)) throw new ForbiddenException('這份作答不能使用語料庫');
    const question = saved
      ? saved.questions.find((item) => item.id === questionId)
      : await this.prisma.question.findFirst({ where: { id: questionId, examId: session.examId }, select: { id: true, type: true } });
    if (!question) throw new ForbiddenException('這一題不屬於這份練習卷');
    if (typeof question.type !== 'string' || !ENGLISH.has(question.type)) throw new ForbiddenException('只有英文寫作題能使用語料庫');
    if (await this.activities.isPreTest(sessionId, session.examId, questionId)) throw new ForbiddenException('前測不能使用語料庫');
    if (await this.activities.preTestPending(sessionId, session.examId)) throw new ForbiddenException('前測完成後才能使用語料庫');
    if (!(await corpusAvailable(this.prisma, run))) throw new ForbiddenException('這份練習卷沒有開放語料庫');
    const result = await this.searchOwners(await corpusOwnerIds(this.prisma, run), q);
    try {
      await this.prisma.writingEvent.create({
        data: { sessionId, questionId, eventType: WRITING_TASK_EVENTS.CORPUS_SEARCH, payload: { query: result.query, matches: result.total, capped: result.capped } },
      });
    } catch (error) {
      this.logger.warn(`Could not log corpus search for session ${sessionId}: ${error instanceof Error ? error.message : error}`);
    }
    return result;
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
