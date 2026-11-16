import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { ensureExamAccess, ensureQuestionAccess, type TeacherActor } from '../auth/access';
import { normalizeQuestionContent } from './question-content.util';

@Injectable()
export class QuestionsService {
  constructor(private prisma: PrismaService) {}

  private async ensureTimingEditable(examId: number) {
    const exam = await this.prisma.exam.findUnique({ where: { id: examId }, select: { status: true, kind: true } });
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
    await this.ensureTimingEditable(data.examId);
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
    await this.ensureTimingEditable(question);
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
    const question = await ensureQuestionAccess(this.prisma, actor, id);
    await this.ensureTimingEditable(question);
    return this.prisma.question.delete({ where: { id } });
  }

  async bulkCreate(
    examId: number,
    questions: { word1?: string; word2?: string; contentHtml?: string; contentJson?: unknown; [key: string]: any }[],
    actor: TeacherActor,
  ) {
    await ensureExamAccess(this.prisma, actor, examId);
    await this.ensureTimingEditable(examId);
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
        examId,
        ...rest,
        ...normalizedContent,
        orderNum: baseOrder + i + 1,
      };
    });
    return this.prisma.question.createMany({ data });
  }

  async saveQuestionImage(dto: { fileName: string; mimeType: string; data: string }) {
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
    const uploadRoot = join(process.cwd(), 'uploads', 'questions');
    await mkdir(uploadRoot, { recursive: true });
    const fallbackExt = extname(String(dto.fileName || '')).toLowerCase();
    const safeExt = [...allowed.values()].includes(fallbackExt) ? fallbackExt : ext;
    const fileName = `${Date.now()}-${randomUUID()}${safeExt}`;
    await writeFile(join(uploadRoot, fileName), buffer);
    return { imageUrl: `/api/uploads/questions/${fileName}` };
  }

  async reorder(questions: { id: number; orderNum: number }[], actor: TeacherActor) {
    for (const q of questions) {
      const examId = await ensureQuestionAccess(this.prisma, actor, q.id);
      await this.ensureTimingEditable(examId);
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
