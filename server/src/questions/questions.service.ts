import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, writeFile, unlink } from 'fs/promises';
import { extname, join } from 'path';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ensureExamAccess, ensureExamManageAccess, ensureQuestionAccess, type TeacherActor } from '../auth/access';
import { normalizeQuestionContent } from './question-content.util';
import { validateQuestionImage } from './image-probe';
import { PracticeDraftGenerator, type DraftInput } from './practice-question-draft';

@Injectable()
export class QuestionsService {
  constructor(private prisma: PrismaService) {}

  private readonly practiceDrafts = new PracticeDraftGenerator();

  async generatePracticeDraft(examId: number, input: DraftInput, actor: TeacherActor, signal?: AbortSignal) {
    if (actor.role !== 'teacher' && actor.role !== 'admin') throw new ForbiddenException();
    if (!Number.isSafeInteger(examId) || examId < 1 || examId > 2147483647) throw new BadRequestException();
    await ensureExamManageAccess(this.prisma, actor, examId);
    const exam = await this.prisma.exam.findUnique({ where: { id: examId, deletedAt: null }, select: { kind: true } });
    if (!exam) throw new NotFoundException('考卷不存在或已移除');
    if (exam.kind !== 'practice') {
      throw new BadRequestException({ code: 'PRACTICE_ONLY', message: '僅能為練習卷產生題目草稿。' });
    }
    return this.practiceDrafts.generate(actor.id, input, signal);
  }

  private async validateImageReferences(examId: number, actor: TeacherActor, value: unknown) {
    if (actor.role === 'admin') return;
    const files = [...new Set([...JSON.stringify(value ?? {}).matchAll(/\/api\/uploads\/questions\/([a-zA-Z0-9-]+\.(?:png|jpg|jpeg|webp|gif))/g)].map(match => match[1]))];
    for (const fileName of files) {
      const upload = await this.prisma.questionImageAsset.findUnique({ where: { fileName } });
      if (upload?.uploadedBy === actor.id && upload.examId === examId) continue;
      const references = await this.prisma.question.findMany({ where: { OR: [{ imageUrl: { contains: fileName } }, { contentHtml: { contains: fileName } }] }, select: { examId: true } });
      let allowed = false;
      for (const source of references) {
        try { await ensureExamAccess(this.prisma, actor, source.examId); allowed = true; break; } catch { /* Another class does not grant permission to reuse its image. */ }
      }
      if (!allowed) throw new BadRequestException('圖片不屬於可存取的考卷，請在此卷重新上傳');
    }
  }

  private async ensureTimingEditable(examId: number, actor: TeacherActor, db: Prisma.TransactionClient = this.prisma) {
    await ensureExamManageAccess(db, actor, examId);
    const exam = await db.exam.findUnique({ where: { id: examId }, select: { status: true, kind: true } });
    if (exam?.status === 'published' && exam.kind !== 'practice') {
      throw new BadRequestException('請先將考卷改回草稿，再修改題目時間或內容');
    }
  }

  async findByExam(examId: number, actor: TeacherActor) {
    await ensureExamAccess(this.prisma, actor, examId);
    return this.prisma.question.findMany({
      where: { examId },
      orderBy: { orderNum: 'asc' },
    });
  }

  async create(data: {
    examId: number;
    type?: string;
    content?: string;
    contentHtml?: string;
    contentJson?: unknown;
    imageUrl?: string;
    imageAlt?: string;
    options?: any;
    answer?: string;
    word1?: string;
    word2?: string;
    orderNum: number;
    maxPoints?: number;
    timeLimit?: number;
  }, actor: TeacherActor) {
    await ensureExamAccess(this.prisma, actor, data.examId);
    await this.ensureTimingEditable(data.examId, actor);
    await this.validateImageReferences(data.examId, actor, data);
    const {
      content,
      contentHtml,
      contentJson,
      ...rest
    } = data;
    const normalizedContent = normalizeQuestionContent({
      content,
      contentHtml,
      contentJson,
    });
    return this.prisma.question.create({
      data: {
        ...rest,
        ...normalizedContent,
      },
    });
  }

  async update(id: number, data: {
    type?: string;
    content?: string;
    contentHtml?: string;
    contentJson?: unknown;
    imageUrl?: string;
    imageAlt?: string;
    options?: any;
    answer?: string;
    word1?: string;
    word2?: string;
    orderNum?: number;
    maxPoints?: number;
    timeLimit?: number;
  }, actor: TeacherActor) {
    const question = await ensureQuestionAccess(this.prisma, actor, id);
    await this.ensureTimingEditable(question, actor);
    await this.validateImageReferences(question, actor, data);
    const {
      content,
      contentHtml,
      contentJson,
      ...rest
    } = data;
    const hasContentUpdate =
      content !== undefined ||
      contentHtml !== undefined ||
      contentJson !== undefined;
    return this.prisma.question.update({
      where: { id },
      data: {
        ...rest,
        ...(hasContentUpdate
          ? normalizeQuestionContent({
              content,
              contentHtml,
              contentJson,
            })
          : {}),
      },
    });
  }

  async delete(id: number, actor: TeacherActor) {
    const examId = await ensureQuestionAccess(this.prisma, actor, id);
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM exams WHERE id = ${examId} FOR UPDATE`;
      await this.ensureTimingEditable(examId, actor, tx);
      const includesQuestion = { path: ['questions'], array_contains: [{ id }] };
      const session = await tx.examSessionDefinition.findFirst({
        where: { session: { examId }, content: includesQuestion }, select: { sessionId: true },
      });
      if (session) throw new BadRequestException('此題已有作答快照，請複製考卷後刪改，以保留原作答與評分參照');
      const version = await tx.examPublicationVersion.findFirst({
        where: { examId, content: includesQuestion }, select: { id: true },
      });
      if (version) throw new BadRequestException('此題已納入發布版本，請複製考卷後刪改，以保留原版本參照');
      return tx.question.delete({ where: { id } });
    });
  }

  async bulkCreate(
    examId: number,
    questions: { word1?: string; word2?: string; contentHtml?: string; contentJson?: unknown; [key: string]: any }[],
    actor: TeacherActor,
  ) {
    await ensureExamAccess(this.prisma, actor, examId);
    await this.ensureTimingEditable(examId, actor);
    await this.validateImageReferences(examId, actor, questions);
    const lastQuestion = await this.prisma.question.findFirst({
      where: { examId },
      orderBy: { orderNum: 'desc' },
      select: { orderNum: true },
    });
    const baseOrder = lastQuestion?.orderNum ?? 0;
    const data = questions.map((q, i) => {
      const {
        content,
        contentHtml,
        contentJson,
        ...rest
      } = q;
      const normalizedContent = normalizeQuestionContent({
        content,
        contentHtml,
        contentJson,
      });
      return {
        ...rest,
        examId,
        ...normalizedContent,
        orderNum: baseOrder + i + 1,
      };
    });
    return this.prisma.question.createMany({ data });
  }

  async saveQuestionImage(dto: { fileName: string; mimeType: string; data: string; examId?: number }, actor: TeacherActor) {
    if (dto.examId) await ensureExamManageAccess(this.prisma, actor, dto.examId);
    else if (actor.role !== 'admin') throw new BadRequestException('請先選擇所屬班級的考卷再上傳圖片');
    const allowed = new Map([
      ['image/jpeg', '.jpg'],
      ['image/png', '.png'],
      ['image/webp', '.webp'],
      ['image/gif', '.gif'],
    ]);
    const mimeType = String(dto.mimeType || '').toLowerCase();
    const ext = allowed.get(mimeType);
    if (!ext) {
      throw new BadRequestException('僅支援 JPG、PNG、WEBP、GIF 圖片');
    }
    const rawData = String(dto.data || '').replace(/^data:[^;]+;base64,/, '');
    let buffer: Buffer;
    try {
      buffer = Buffer.from(rawData, 'base64');
    } catch {
      throw new BadRequestException('圖片資料格式錯誤');
    }
    if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) {
      throw new BadRequestException('圖片大小需小於 12MB');
    }
    await validateQuestionImage(buffer, mimeType);
    const uploadRoot = join(process.cwd(), 'uploads', 'questions');
    await mkdir(uploadRoot, { recursive: true });
    const safeExt = ext;
    const fileName = `${Date.now()}-${randomUUID()}${safeExt}`;
    await writeFile(join(uploadRoot, fileName), buffer);
    try { await this.prisma.questionImageAsset.create({ data: { fileName, examId: dto.examId, uploadedBy: actor.id, mimeType, sizeBytes: buffer.length } }); }
    catch (error) { await unlink(join(uploadRoot, fileName)).catch(() => undefined); throw error; }
    return { imageUrl: `/api/uploads/questions/${fileName}` };
  }

  async reorder(questions: { id: number; orderNum: number }[], actor: TeacherActor) {
    for (const q of questions) {
      const examId = await ensureQuestionAccess(this.prisma, actor, q.id);
      await this.ensureTimingEditable(examId, actor);
    }
    const updates = questions.map((q) =>
      this.prisma.question.update({
        where: { id: q.id },
        data: { orderNum: q.orderNum },
      }),
    );
    return this.prisma.$transaction(updates);
  }
}
