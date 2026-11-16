import { resultDateWhere } from './result-date.util';
import { parseAiSettings } from '../writing/ai-settings';
import { Injectable, BadRequestException, NotFoundException, Inject, forwardRef } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import { computeTimeRemainingSeconds } from './exam-time.util';
import { questionDeadline, questionStartsAt } from './question-time.util';
import { mapSessionsWithReviewFlags } from './sessionReviewFlags';
import {
  ensureClassAccess,
  ensureExamAccess,
  isAdminRole,
  type TeacherActor,
} from '../auth/access';

function parseTeacherExamDate(input: string): Date {
  const trimmed = String(input).trim();
  if (!trimmed) {
    throw new BadRequestException('考試時間不可為空');
  }
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed)
    ? trimmed
    : `${trimmed}+08:00`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('考試時間格式無效');
  }
  return parsed;
}

function countEnglishWords(input: string): number {
  const matches = String(input || '').trim().match(/[A-Za-z]+(?:[-'][A-Za-z]+)*/g);
  return matches ? matches.length : 0;
}

function hasAnswerContent(input: string | null | undefined): boolean {
  return String(input ?? '').trim().length > 0;
}

function isWritingQuestionType(type: string | null | undefined): boolean {
  return ['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'].includes(String(type));
}

function normalizeTelemetryTimestamp(input: string | null | undefined): Date {
  const raw = String(input ?? '').trim();
  if (!raw) return new Date();
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return new Date();
  return parsed;
}

function normalizeTelemetryJson(
  input: unknown,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (input === undefined) return undefined;
  if (input === null) return Prisma.DbNull;
  try {
    return JSON.parse(JSON.stringify(input)) as Prisma.InputJsonValue;
  } catch {
    return undefined;
  }
}

@Injectable()
export class ExamsService {
  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => ScoringService))
    private scoringService: ScoringService,
  ) {}

  private queueSubmittedSessionScoring(sessionId: number, attempt = 0) {
    const retryDelays = [2_000, 10_000, 30_000];
    this.scoringService.scoreSubmittedSession(sessionId).catch((err) => {
      const nextDelay = retryDelays[attempt];
      if (nextDelay !== undefined) {
        console.warn(
          `Background scoring failed for session ${sessionId}; retrying in ${nextDelay}ms:`,
          err,
        );
        setTimeout(() => this.queueSubmittedSessionScoring(sessionId, attempt + 1), nextDelay);
        return;
      }
      console.error(`Background scoring failed for session ${sessionId} after retries:`, err);
    });
  }

  private async markSessionSubmitted(sessionId: number, allowedStatuses: string[] = ['in_progress']) {
    const result = await this.prisma.examSession.updateMany({
      where: { id: sessionId, status: { in: allowedStatuses } },
      data: { status: 'submitted', submittedAt: new Date() },
    });
    if (result.count > 0) {
      await this.prisma.examSession.updateMany({
        where: {
          id: sessionId,
          answeredQuestionCount: 0,
          resultFlag: null,
        },
        data: { resultFlag: 'blank' },
      });
      this.queueSubmittedSessionScoring(sessionId);
    }
    return result.count > 0;
  }

  async findAll(actor: TeacherActor, classId?: number, page?: number, limit?: number) {
    if (classId) {
      await ensureClassAccess(this.prisma, actor, classId);
    }
    const andWhere: Prisma.ExamWhereInput[] = [
      { deletedAt: null },
    ];
    if (classId) {
      andWhere.push({ examClasses: { some: { classId } } });
    }
    if (!isAdminRole(actor.role)) {
      andWhere.push({
        examClasses: { some: { class: { teachers: { some: { teacherId: actor.id } } } } },
      });
    }
    const where: Prisma.ExamWhereInput = {
      deletedAt: null,
      AND: andWhere,
    };
    const include = {
      examClasses: { include: { class: { select: { id: true, name: true } } } },
      _count: { select: { questions: true, sessions: true } },
    };
    const orderBy: any = { createdAt: 'desc' };

    if (page === undefined && limit === undefined) {
      return this.prisma.exam.findMany({ where, include, orderBy });
    }

    const p = page || 1;
    const l = limit || 20;
    const skip = (p - 1) * l;

    const [items, total] = await Promise.all([
      this.prisma.exam.findMany({
        where,
        include,
        orderBy,
        skip,
        take: l,
      }),
      this.prisma.exam.count({ where }),
    ]);
    return { items, total, page: p, limit: l, totalPages: Math.ceil(total / l) };
  }

  async findOptions(actor: TeacherActor, classId?: number) {
    if (classId) {
      await ensureClassAccess(this.prisma, actor, classId);
    }
    const andWhere: Prisma.ExamWhereInput[] = [{ deletedAt: null }];
    if (classId) {
      andWhere.push({ examClasses: { some: { classId } } });
    }
    if (!isAdminRole(actor.role)) {
      andWhere.push({
        examClasses: { some: { class: { teachers: { some: { teacherId: actor.id } } } } },
      });
    }
    return this.prisma.exam.findMany({
      where: { deletedAt: null, AND: andWhere },
      select: { id: true, title: true },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
    });
  }

  async findById(id: number, actor: TeacherActor) {
    await ensureExamAccess(this.prisma, actor, id);
    return this.prisma.exam.findFirst({
      where: { id, deletedAt: null },
      include: {
        questions: { orderBy: { orderNum: 'asc' } },
        examClasses: { include: { class: { select: { id: true, name: true } } } },
      },
    });
  }

  async create(data: {
    title: string;
    instructions?: string;
    aiSettings?: unknown;
    typeInstructions?: Prisma.InputJsonValue;
    classIds: number[];
    difficulty?: string;
    kind?: string;
    timeLimit: number;
    startTime: string;
    endTime: string;
    createdBy: number;
  }, actor: TeacherActor) {
    const uniqueClassIds = [...new Set(data.classIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (uniqueClassIds.length === 0) {
      throw new BadRequestException('至少選擇一個適用班級');
    }
    for (const classId of uniqueClassIds) {
      await ensureClassAccess(this.prisma, actor, classId);
    }
    const kind = data.kind === 'practice' ? 'practice' : 'assessment';
    return this.prisma.$transaction(async (tx) => {
      const exam = await tx.exam.create({
        data: {
          title: data.title,
          aiSettings: parseAiSettings(data.aiSettings),
          instructions: data.instructions?.trim() || null,
          typeInstructions: data.typeInstructions ?? undefined,
          difficulty: data.difficulty,
          kind,
          timeLimit: data.timeLimit,
          startTime: parseTeacherExamDate(data.startTime),
          endTime: parseTeacherExamDate(data.endTime),
          createdBy: data.createdBy,
          examClasses: {
            create: uniqueClassIds.map((classId) => ({ classId })),
          },
        },
        include: {
          examClasses: { include: { class: { select: { id: true, name: true } } } },
        },
      });
      return exam;
    });
  }

  async update(
    id: number,
    data: Partial<{
      title: string;
      instructions: string;
      aiSettings: unknown;
      typeInstructions: Prisma.InputJsonValue;
      classIds: number[];
      difficulty: string;
      kind: string;
      timeLimit: number;
      startTime: string;
      endTime: string;
      status: string;
    }>,
    actor: TeacherActor,
  ) {
    await ensureExamAccess(this.prisma, actor, id);

    const { classIds, typeInstructions, aiSettings, ...rest } = data;
    const currentExam = await this.prisma.exam.findUniqueOrThrow({ where: { id }, select: { status: true, kind: true, timeLimit: true } });
    if (currentExam.status === 'published' && currentExam.kind !== 'practice' && data.timeLimit !== undefined && data.timeLimit !== currentExam.timeLimit) {
      throw new BadRequestException('請先將考卷改回草稿，再修改總時間');
    }
    const updateData: any = {
      ...rest,
      ...(aiSettings !== undefined ? { aiSettings: parseAiSettings(aiSettings) } : {}),
      ...(data.instructions !== undefined ? { instructions: data.instructions.trim() || null } : {}),
      ...(typeInstructions !== undefined ? { typeInstructions: typeInstructions ?? Prisma.DbNull } : {}),
    };
    if (data.startTime) updateData.startTime = parseTeacherExamDate(data.startTime);
    if (data.endTime) updateData.endTime = parseTeacherExamDate(data.endTime);
    if (data.kind !== undefined) {
      updateData.kind = data.kind === 'practice' ? 'practice' : 'assessment';
    }

    if (classIds !== undefined) {
      const uniqueClassIds = [...new Set(classIds)].filter((cid) => Number.isInteger(cid) && cid > 0);
      if (uniqueClassIds.length === 0) {
        throw new BadRequestException('至少選擇一個適用班級');
      }
      for (const classId of uniqueClassIds) {
        await ensureClassAccess(this.prisma, actor, classId);
      }
      return this.prisma.$transaction(async (tx) => {
        await tx.examClass.deleteMany({ where: { examId: id } });
        await tx.examClass.createMany({
          data: uniqueClassIds.map((classId) => ({ examId: id, classId })),
        });
        const hasExamFieldUpdates = Object.keys(updateData).length > 0;
        if (hasExamFieldUpdates) {
          return tx.exam.update({
            where: { id },
            data: updateData,
            include: {
              examClasses: { include: { class: { select: { id: true, name: true } } } },
            },
          });
        }
        return tx.exam.findUniqueOrThrow({
          where: { id },
          include: {
            examClasses: { include: { class: { select: { id: true, name: true } } } },
          },
        });
      });
    }

    return this.prisma.exam.update({ where: { id }, data: updateData });
  }

  async delete(id: number, actor: TeacherActor) {
    await ensureExamAccess(this.prisma, actor, id);
    return this.prisma.exam.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  async copy(id: number, actor: TeacherActor) {
    await ensureExamAccess(this.prisma, actor, id);
    const source = await this.prisma.exam.findFirst({
      where: { id, deletedAt: null },
      include: {
        examClasses: true,
        questions: { orderBy: { orderNum: 'asc' } },
      },
    });
    if (!source) throw new NotFoundException('考卷不存在');
    for (const row of source.examClasses) {
      await ensureClassAccess(this.prisma, actor, row.classId);
    }

    return this.prisma.$transaction(async (tx) => {
      const exam = await tx.exam.create({
        data: {
          title: `${source.title}（複製）`,
          instructions: source.instructions,
          aiSettings: parseAiSettings(source.aiSettings),
          typeInstructions: source.typeInstructions ?? undefined,
          difficulty: source.difficulty,
          kind: source.kind,
          timeLimit: source.timeLimit,
          startTime: source.startTime,
          endTime: source.endTime,
          status: 'draft',
          createdBy: actor.id,
          examClasses: {
            create: source.examClasses.map((row) => ({ classId: row.classId })),
          },
          questions: {
            create: source.questions.map((q) => ({
              type: q.type,
              content: q.content,
              contentHtml: q.contentHtml,
              contentJson: q.contentJson === null ? undefined : q.contentJson,
              imageUrl: q.imageUrl,
              imageAlt: q.imageAlt,
              options: q.options === null ? undefined : q.options,
              answer: q.answer,
              word1: q.word1,
              word2: q.word2,
              orderNum: q.orderNum,
              timeLimit: q.timeLimit,
              maxPoints: q.maxPoints,
            })),
          },
        },
        include: {
          examClasses: { include: { class: { select: { id: true, name: true } } } },
          _count: { select: { questions: true, sessions: true } },
        },
      });
      return exam;
    });
  }

  async publish(id: number, actor: TeacherActor) {
    await ensureExamAccess(this.prisma, actor, id);
    const exam = await this.prisma.exam.findFirst({ where: { id, deletedAt: null } });
    if (!exam) throw new NotFoundException('考卷不存在或已移除');
    const questions = await this.prisma.question.findMany({ where: { examId: id }, select: { timeLimit: true } });
    if (questions.length === 0) {
      throw new BadRequestException('考卷尚未建立題目，無法發放');
    }
    if (exam.kind !== 'practice' && questions.some((question) => !question.timeLimit)) {
      throw new BadRequestException('請先設定每題的作答時間');
    }
    if (exam.kind !== 'practice' && questions.reduce((sum, question) => sum + (question.timeLimit ?? 0), 0) !== exam.timeLimit) {
      throw new BadRequestException('各題作答時間總和須等於考卷總時間');
    }
    return this.prisma.exam.update({
      where: { id },
      data: { status: 'published' },
    });
  }

  /** 將已發放考卷改回草稿；僅在尚無任何學生考試紀錄時允許，避免影響已進入或已交卷資料 */
  async unpublish(id: number, actor: TeacherActor) {
    await ensureExamAccess(this.prisma, actor, id);
    const exam = await this.prisma.exam.findFirst({ where: { id, deletedAt: null } });
    if (!exam) throw new NotFoundException('考卷不存在或已移除');
    if (exam.status !== 'published') {
      throw new BadRequestException('僅已發放之考卷可取消發放');
    }
    const sessionCount = await this.prisma.examSession.count({ where: { examId: id } });
    if (sessionCount > 0) {
      throw new BadRequestException('已有學生產生考試紀錄，無法取消發放');
    }
    return this.prisma.exam.update({
      where: { id },
      data: { status: 'draft' },
    });
  }

  async startSession(studentId: number, examId: number) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, classes: { select: { classId: true } } },
    });
    if (!student) throw new NotFoundException('學生不存在');
    const classIds = student.classes.map((row) => row.classId);
    if (classIds.length === 0) {
      throw new BadRequestException('學生尚未加入任何班級');
    }
    const exam = await this.prisma.exam.findFirst({
      where: {
        id: examId,
        deletedAt: null,
        examClasses: { some: { classId: { in: classIds } } },
      },
      include: { questions: { orderBy: { orderNum: 'asc' } } },
    });

    if (!exam) throw new NotFoundException('考卷不存在或未分配給此班級');
    if (exam.kind === 'practice') {
      throw new BadRequestException('此為練習卷，請使用練習模式進入');
    }
    if (exam.status !== 'published') throw new BadRequestException('考卷未開放');
    if (exam.questions.length === 0) throw new BadRequestException('考卷尚未建立題目');

    const now = new Date();
    if (now < exam.startTime || now > exam.endTime) {
      throw new BadRequestException('不在考試時間內');
    }

    const existingSession = await this.prisma.examSession.findUnique({
      where: { studentId_examId: { studentId: student.id, examId } },
    });

    if (
      existingSession &&
      (existingSession.status === 'submitted' ||
        existingSession.status === 'graded' ||
        existingSession.submittedAt)
    ) {
      throw new BadRequestException('已完成此考試');
    }

    if (existingSession && (existingSession.status === 'in_progress' || existingSession.status === 'paused')) {
      const session = await this.prisma.examSession.findUniqueOrThrow({
        where: { id: existingSession.id },
        include: { exam: true, answers: true },
      });
      const timeRemainingSeconds = computeTimeRemainingSeconds(
        session.startedAt,
        exam.timeLimit,
        now,
        exam.endTime,
      );
      if (timeRemainingSeconds <= 0) {
        await this.markSessionSubmitted(session.id, ['in_progress', 'paused']);
        throw new BadRequestException('作答時間已結束，系統已自動交卷');
      }
      return {
        session,
        questions: exam.questions,
        timeLimit: exam.timeLimit,
        timeRemainingSeconds,
      };
    }

    try {
      const session = await this.prisma.examSession.upsert({
        where: { studentId_examId: { studentId: student.id, examId } },
        update: { status: 'in_progress', startedAt: new Date() },
        create: {
          studentId: student.id,
          examId,
          status: 'in_progress',
          startedAt: new Date(),
        },
        include: { exam: true, answers: true },
      });

      const timeRemainingSeconds = computeTimeRemainingSeconds(
        session.startedAt,
        exam.timeLimit,
        now,
        exam.endTime,
      );
      return {
        session,
        questions: exam.questions,
        timeLimit: exam.timeLimit,
        timeRemainingSeconds,
      };
    } catch (e: unknown) {
      // 並行請求（例如 React Strict Mode 雙次掛載）可能同時 create，第二筆撞 unique
      if (e && typeof e === 'object' && 'code' in e && (e as { code: string }).code === 'P2002') {
        const session = await this.prisma.examSession.findUniqueOrThrow({
          where: { studentId_examId: { studentId: student.id, examId } },
          include: { exam: true, answers: true },
        });
        if (session.status === 'submitted' || session.status === 'graded' || session.submittedAt) {
          throw new BadRequestException('已完成此考試');
        }
        const timeRemainingSeconds = computeTimeRemainingSeconds(
          session.startedAt,
          exam.timeLimit,
          now,
          exam.endTime,
        );
        if (timeRemainingSeconds <= 0) {
          await this.markSessionSubmitted(session.id, ['in_progress', 'paused']);
          throw new BadRequestException('作答時間已結束，系統已自動交卷');
        }
        return {
          session,
          questions: exam.questions,
          timeLimit: exam.timeLimit,
          timeRemainingSeconds,
        };
      }
      throw e;
    }
  }

  async startPracticeSession(studentId: number, examId: number) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, classes: { select: { classId: true } } },
    });
    if (!student) throw new NotFoundException('學生不存在');
    const classIds = student.classes.map((row) => row.classId);
    if (classIds.length === 0) {
      throw new BadRequestException('學生尚未加入任何班級');
    }
    const exam = await this.prisma.exam.findFirst({
      where: {
        id: examId,
        deletedAt: null,
        kind: 'practice',
        examClasses: { some: { classId: { in: classIds } } },
      },
      include: { questions: { orderBy: { orderNum: 'asc' } } },
    });
    if (!exam) throw new NotFoundException('練習卷不存在或未分配給此班級');
    if (exam.status !== 'published') throw new BadRequestException('練習卷未開放');
    if (exam.questions.length === 0) throw new BadRequestException('練習卷尚未建立題目');

    const existingSession = await this.prisma.examSession.findUnique({
      where: { studentId_examId: { studentId: student.id, examId } },
      select: { id: true, status: true, submittedAt: true },
    });
    if (
      existingSession &&
      (existingSession.status === 'submitted' ||
        existingSession.status === 'graded' ||
        existingSession.submittedAt)
    ) {
      throw new BadRequestException('此練習已送出，請至成績頁查看批改結果');
    }

    let session = await this.prisma.examSession.upsert({
      where: { studentId_examId: { studentId: student.id, examId } },
      update: {
        status: 'in_progress',
        submittedAt: null,
        resultFlag: null,
      },
      create: {
        studentId: student.id,
        examId,
        aiSettingsSnapshot: parseAiSettings(exam.aiSettings),
        status: 'in_progress',
        startedAt: new Date(),
      },
      include: { exam: true, answers: true },
    });

    if (session.aiSettingsSnapshot == null) {
      await this.prisma.examSession.updateMany({
        where: { id: session.id, aiSettingsSnapshot: { equals: Prisma.DbNull } },
        data: { aiSettingsSnapshot: parseAiSettings(exam.aiSettings) },
      });
      session = await this.prisma.examSession.findUniqueOrThrow({
        where: { id: session.id }, include: { exam: true, answers: true },
      });
    }

    return {
      session,
      questions: exam.questions,
      timeLimit: exam.timeLimit,
      timeRemainingSeconds: Math.max(0, exam.timeLimit) * 60,
      kind: 'practice' as const,
    };
  }

  async submitAnswer(
    sessionId: number,
    studentId: number,
    questionId: number,
    content: string,
    metrics?: { writingDurationSeconds?: number; timeSpentSeconds?: number; wordCount?: number },
  ) {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: { exam: true },
    });
    if (!session) throw new NotFoundException('考試工作階段不存在');
    if (session.studentId !== studentId) {
      throw new ForbiddenException('無權存取此考試工作階段');
    }
    if (session.status !== 'in_progress') {
      throw new BadRequestException('目前狀態無法作答');
    }
    const isPractice = session.exam.kind === 'practice';
    if (!isPractice) {
      const remaining = computeTimeRemainingSeconds(
        session.startedAt,
        session.exam.timeLimit,
        new Date(),
        session.exam.endTime,
      );
      if (remaining <= 0) {
        throw new BadRequestException('作答時間已結束');
      }
    }
    const question = await this.prisma.question.findUnique({
      where: { id: questionId },
      select: { id: true, examId: true, type: true },
    });
    if (!question || question.examId !== session.examId) {
      throw new BadRequestException('題目不屬於此考卷');
    }
    if (!isPractice) {
      const orderedQuestions = await this.prisma.question.findMany({
        where: { examId: session.examId },
        orderBy: { orderNum: 'asc' },
        select: { id: true, timeLimit: true },
      });
      const deadline = questionDeadline(session.startedAt, orderedQuestions, questionId);
      const startsAt = questionStartsAt(session.startedAt, orderedQuestions, questionId);
      if (startsAt !== null && Date.now() < startsAt) {
        throw new BadRequestException('此題作答時間尚未開始');
      }
      if (deadline !== null && Date.now() > deadline + 5000) {
        throw new BadRequestException('此題作答時間已結束');
      }
    }
    const isWritingQuestion = isWritingQuestionType(question.type);
    const normalizedContent = String(content ?? '');
    const writingDurationSeconds =
      metrics?.writingDurationSeconds !== undefined
        ? Math.max(0, Math.round(Number(metrics.writingDurationSeconds)) || 0)
        : undefined;
    const timeSpentSegment =
      metrics?.timeSpentSeconds !== undefined
        ? Math.max(0, Math.round(Number(metrics.timeSpentSeconds)) || 0)
        : 0;
    const wordCount =
      metrics?.wordCount !== undefined
        ? Math.max(0, Math.round(Number(metrics.wordCount)) || 0)
        : isWritingQuestion
          ? countEnglishWords(normalizedContent)
          : undefined;
    const existingAnswer = await this.prisma.answer.findUnique({
      where: { sessionId_questionId: { sessionId, questionId } },
      select: { id: true, content: true, timeSpentSeconds: true, writingDurationSeconds: true },
    });
    const hadAnswerBefore = hasAnswerContent(existingAnswer?.content);
    const hasAnswerNow = hasAnswerContent(normalizedContent);
    const accumulatedTimeSpent =
      (existingAnswer?.timeSpentSeconds ?? 0) + (timeSpentSegment > 0 ? timeSpentSegment : 0);
    const accumulatedWritingDuration =
      writingDurationSeconds !== undefined
        ? (existingAnswer?.writingDurationSeconds ?? 0) + writingDurationSeconds
        : undefined;

    const row = await this.prisma.answer.upsert({
      where: { sessionId_questionId: { sessionId, questionId } },
      update: {
        content: normalizedContent,
        ...(accumulatedWritingDuration !== undefined ? { writingDurationSeconds: accumulatedWritingDuration } : {}),
        ...(timeSpentSegment > 0 ? { timeSpentSeconds: accumulatedTimeSpent } : {}),
        ...(wordCount !== undefined ? { wordCount } : {}),
      },
      create: {
        sessionId,
        questionId,
        content: normalizedContent,
        ...(writingDurationSeconds !== undefined ? { writingDurationSeconds } : {}),
        ...(timeSpentSegment > 0 ? { timeSpentSeconds: timeSpentSegment } : {}),
        ...(wordCount !== undefined ? { wordCount } : {}),
      },
    });

    if (!hadAnswerBefore && hasAnswerNow) {
      await this.prisma.examSession.update({
        where: { id: sessionId },
        data: {
          answeredQuestionCount: {
            increment: 1,
          },
        },
      });
    } else if (hadAnswerBefore && !hasAnswerNow) {
      await this.prisma.examSession.updateMany({
        where: {
          id: sessionId,
          answeredQuestionCount: { gt: 0 },
        },
        data: {
          answeredQuestionCount: {
            decrement: 1,
          },
        },
      });
    }

    return row;
  }

  async recordWritingTelemetry(
    sessionId: number,
    studentId: number,
    telemetry?: {
      events?: Array<{
        questionId?: number;
        eventType: string;
        payload?: unknown;
        createdAt?: string;
      }>;
      snapshots?: Array<{
        questionId: number;
        content: string;
        wordCount?: number;
        writingDurationSeconds?: number;
        snapshotType?: string;
        capturedAt?: string;
      }>;
      aiUsages?: Array<{
        questionId?: number;
        featureType: string;
        inputContent?: string;
        aiResponse?: string;
        adopted?: boolean;
        studentTextBefore?: string;
        studentTextAfter?: string;
        adoptedChanges?: unknown;
        createdAt?: string;
        adoptedAt?: string;
      }>;
    },
  ) {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: { exam: true },
    });
    if (!session) throw new NotFoundException('考試工作階段不存在');
    if (session.studentId !== studentId) {
      throw new ForbiddenException('無權存取此考試工作階段');
    }
    // Research writing logs (hints / AI drafts / timing) are practice-mode only.
    if (session.exam.kind !== 'practice') {
      return { ok: true, events: 0, snapshots: 0, aiUsages: 0, skipped: true, reason: 'assessment' };
    }

    const eventRows = Array.isArray(telemetry?.events) ? telemetry.events.slice(0, 200) : [];
    const snapshotRows = Array.isArray(telemetry?.snapshots) ? telemetry.snapshots.slice(0, 100) : [];
    const aiUsageRows = Array.isArray(telemetry?.aiUsages) ? telemetry.aiUsages.slice(0, 50) : [];

    if (eventRows.length === 0 && snapshotRows.length === 0 && aiUsageRows.length === 0) {
      return { ok: true, events: 0, snapshots: 0, aiUsages: 0 };
    }

    const questions = await this.prisma.question.findMany({
      where: { examId: session.examId },
      select: { id: true, type: true },
    });
    const validQuestionIds = new Set(questions.map((question) => question.id));
    const validWritingQuestionIds = new Set(
      questions.filter((question) => isWritingQuestionType(question.type)).map((question) => question.id),
    );

    const normalizedEvents = eventRows
      .map((event) => {
        const questionId =
          Number.isFinite(Number(event?.questionId)) && validQuestionIds.has(Number(event?.questionId))
            ? Number(event?.questionId)
            : null;
        const eventType = String(event?.eventType ?? '').trim().slice(0, 80);
        if (!eventType) return null;
        const payload = normalizeTelemetryJson(event?.payload);
        return {
          sessionId,
          questionId,
          eventType,
          createdAt: normalizeTelemetryTimestamp(event?.createdAt),
          ...(payload !== undefined ? { payload } : {}),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const normalizedSnapshots = snapshotRows
      .map((snapshot) => {
        const questionId = Number(snapshot?.questionId);
        if (!validWritingQuestionIds.has(questionId)) return null;
        return {
          sessionId,
          questionId,
          content: String(snapshot?.content ?? ''),
          wordCount:
            snapshot?.wordCount !== undefined
              ? Math.max(0, Math.round(Number(snapshot.wordCount)) || 0)
              : countEnglishWords(String(snapshot?.content ?? '')),
          writingDurationSeconds:
            snapshot?.writingDurationSeconds !== undefined
              ? Math.max(0, Math.round(Number(snapshot.writingDurationSeconds)) || 0)
              : undefined,
          snapshotType: String(snapshot?.snapshotType ?? 'interval').trim().slice(0, 50) || 'interval',
          capturedAt: normalizeTelemetryTimestamp(snapshot?.capturedAt),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const normalizedAiUsages = aiUsageRows
      .map((usage) => {
        const rawQuestionId = usage?.questionId;
        const questionId =
          rawQuestionId !== undefined && rawQuestionId !== null && validWritingQuestionIds.has(Number(rawQuestionId))
            ? Number(rawQuestionId)
            : null;
        const featureType = String(usage?.featureType ?? '').trim().slice(0, 80);
        if (!featureType) return null;
        const adoptedChanges = normalizeTelemetryJson(usage?.adoptedChanges);
        return {
          sessionId,
          questionId,
          featureType,
          inputContent:
            usage?.inputContent !== undefined ? String(usage.inputContent) : undefined,
          aiResponse:
            usage?.aiResponse !== undefined ? String(usage.aiResponse) : undefined,
          adopted:
            typeof usage?.adopted === 'boolean' ? usage.adopted : undefined,
          studentTextBefore:
            usage?.studentTextBefore !== undefined ? String(usage.studentTextBefore) : undefined,
          studentTextAfter:
            usage?.studentTextAfter !== undefined ? String(usage.studentTextAfter) : undefined,
          createdAt: normalizeTelemetryTimestamp(usage?.createdAt),
          adoptedAt:
            usage?.adoptedAt !== undefined ? normalizeTelemetryTimestamp(usage.adoptedAt) : undefined,
          ...(adoptedChanges !== undefined ? { adoptedChanges } : {}),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    await this.prisma.$transaction(async (tx) => {
      const telemetryTx = tx as any;
      if (normalizedSnapshots.length > 0) {
        await telemetryTx.writingSnapshot.createMany({ data: normalizedSnapshots });
      }
      for (const event of normalizedEvents) {
        await telemetryTx.writingEvent.create({ data: event });
      }
      for (const usage of normalizedAiUsages) {
        await telemetryTx.aiUsageLog.create({ data: usage });
      }
    });

    return {
      ok: true,
      events: normalizedEvents.length,
      snapshots: normalizedSnapshots.length,
      aiUsages: normalizedAiUsages.length,
    };
  }

  private async upsertAnswersBeforeSubmit(
    sessionId: number,
    examId: number,
    answers?: Array<{
      questionId: number;
      content: string;
      writingDurationSeconds?: number;
      wordCount?: number;
    }>,
  ) {
    if (!answers?.length) return;
    const questionRows = await this.prisma.question.findMany({
      where: { examId },
      select: { id: true, type: true },
    });
    const questionMap = new Map(questionRows.map((q) => [q.id, q.type]));
    const latestByQuestion = new Map<number, {
      content: string;
      writingDurationSeconds?: number;
      wordCount?: number;
    }>();

    for (const answer of answers) {
      const questionId = Number(answer?.questionId);
      if (!Number.isFinite(questionId) || !questionMap.has(questionId)) continue;
      latestByQuestion.set(questionId, {
        content: String(answer?.content ?? ''),
        writingDurationSeconds: answer?.writingDurationSeconds,
        wordCount: answer?.wordCount,
      });
    }
    if (latestByQuestion.size === 0) return;

    await this.prisma.$transaction(async (tx) => {
      for (const [questionId, answer] of latestByQuestion) {
        const questionType = questionMap.get(questionId);
        const normalizedContent = String(answer.content ?? '');
        const isWritingQuestion = isWritingQuestionType(String(questionType));
        const writingDurationSeconds =
          answer.writingDurationSeconds !== undefined
            ? Math.max(0, Math.round(Number(answer.writingDurationSeconds)) || 0)
            : undefined;
        const wordCount =
          answer.wordCount !== undefined
            ? Math.max(0, Math.round(Number(answer.wordCount)) || 0)
            : isWritingQuestion
              ? countEnglishWords(normalizedContent)
              : undefined;
        await tx.answer.upsert({
          where: { sessionId_questionId: { sessionId, questionId } },
          update: {
            content: normalizedContent,
            ...(writingDurationSeconds !== undefined ? { writingDurationSeconds } : {}),
            ...(wordCount !== undefined ? { wordCount } : {}),
          },
          create: {
            sessionId,
            questionId,
            content: normalizedContent,
            ...(writingDurationSeconds !== undefined ? { writingDurationSeconds } : {}),
            ...(wordCount !== undefined ? { wordCount } : {}),
          },
        });
      }
      const savedAnswers = await tx.answer.findMany({
        where: { sessionId },
        select: { content: true },
      });
      const answeredQuestionCount = savedAnswers.filter((row) => hasAnswerContent(row.content)).length;
      await tx.examSession.update({
        where: { id: sessionId },
        data: { answeredQuestionCount },
      });
    });
  }

  async submitExam(
    sessionId: number,
    studentId: number,
    answers?: Array<{
      questionId: number;
      content: string;
      writingDurationSeconds?: number;
      wordCount?: number;
    }>,
  ) {
    const existing = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: { exam: true },
    });
    if (!existing) throw new NotFoundException('考試工作階段不存在');
    if (existing.studentId !== studentId) {
      throw new ForbiddenException('無權存取此考試工作階段');
    }
    if (existing.status === 'submitted' || existing.status === 'graded' || existing.submittedAt) {
      throw new BadRequestException('已交卷');
    }
    if (existing.status !== 'in_progress') {
      throw new BadRequestException('目前狀態無法交卷');
    }

    const orderedQuestions = existing.exam.kind === 'practice' ? [] : await this.prisma.question.findMany({
      where: { examId: existing.examId },
      orderBy: { orderNum: 'asc' },
      select: { id: true, timeLimit: true },
    });
    const onTimeAnswers = answers?.filter((answer) => {
      const deadline = questionDeadline(existing.startedAt, orderedQuestions, Number(answer.questionId));
      const startsAt = questionStartsAt(existing.startedAt, orderedQuestions, Number(answer.questionId));
      return (startsAt === null || Date.now() >= startsAt) && (deadline === null || Date.now() <= deadline + 5000);
    });
    await this.upsertAnswersBeforeSubmit(sessionId, existing.examId, onTimeAnswers);
    const submitted = await this.markSessionSubmitted(sessionId);
    if (!submitted) {
      throw new BadRequestException('已交卷');
    }

    const session = await this.prisma.examSession.findUniqueOrThrow({ where: { id: sessionId } });

    return session;
  }

  private async settleAbsentSessionsForResults(classId: number, examId?: number) {
    const now = new Date();
    const exams = await this.prisma.exam.findMany({
      where: {
        deletedAt: null,
        status: { in: ['published', 'closed'] },
        endTime: { lt: now },
        examClasses: { some: { classId } },
        ...(examId ? { id: examId } : {}),
      },
      select: {
        id: true,
        endTime: true,
        questions: {
          select: { id: true, type: true },
          orderBy: { orderNum: 'asc' },
        },
      },
    });
    if (exams.length === 0) return;

    const students = await this.prisma.student.findMany({
      where: { classes: { some: { classId } } },
      select: { id: true },
    });
    if (students.length === 0) return;

    const studentIds = students.map((student) => student.id);
    for (const exam of exams) {
      const existing = await this.prisma.examSession.findMany({
        where: { examId: exam.id, studentId: { in: studentIds } },
        select: { studentId: true },
      });
      const existingStudentIds = new Set(existing.map((session) => session.studentId));
      const missingStudentIds = studentIds.filter((studentId) => !existingStudentIds.has(studentId));
      if (missingStudentIds.length === 0) continue;

      await this.prisma.$transaction(async (tx) => {
        await tx.examSession.createMany({
          data: missingStudentIds.map((studentId) => ({
            studentId,
            examId: exam.id,
            status: 'graded',
            resultFlag: 'absent',
            submittedAt: exam.endTime,
            answeredQuestionCount: 0,
            overallFeedbackZh: '缺考，總分以 0 分計算。',
            overallFeedbackEn: 'Absent. The final score is 0.',
          })),
          skipDuplicates: true,
        });

        const createdSessions = await tx.examSession.findMany({
          where: {
            examId: exam.id,
            studentId: { in: missingStudentIds },
            resultFlag: 'absent',
          },
          select: { id: true },
        });
        if (createdSessions.length === 0 || exam.questions.length === 0) return;

        const absentAnswers = createdSessions.flatMap((session) =>
          exam.questions.map((question) => ({
            sessionId: session.id,
            questionId: question.id,
            content: '',
            aiScore: 0,
            aiFeedback: '缺考，成績以 0 分計算。',
            aiModel: 'system',
            writingDurationSeconds: 0,
            wordCount: 0,
            writingScore: ['general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'].includes(question.type) ? 0 : null,
            cefrLevel: null,
          })),
        );
        for (let i = 0; i < absentAnswers.length; i += 1000) {
          await tx.answer.createMany({
            data: absentAnswers.slice(i, i + 1000),
            skipDuplicates: true,
          });
        }
      });
    }
  }

  private async settleExpiredStartedSessionsForResults(classId: number, examId?: number) {
    const now = new Date();
    const sessions = await this.prisma.examSession.findMany({
      where: {
        status: { in: ['in_progress', 'paused'] },
        student: { classes: { some: { classId } } },
        exam: {
          deletedAt: null,
          examClasses: { some: { classId } },
          ...(examId ? { id: examId } : {}),
        },
      },
      select: {
        id: true,
        startedAt: true,
        answeredQuestionCount: true,
        exam: { select: { endTime: true, timeLimit: true } },
      },
    });

    for (const session of sessions) {
      const startedAt = session.startedAt ? new Date(session.startedAt) : null;
      const timeLimitMs = Math.max(0, Number(session.exam.timeLimit) || 0) * 60_000;
      const timeLimitEndedAt = startedAt && timeLimitMs > 0
        ? new Date(startedAt.getTime() + timeLimitMs)
        : null;
      const isExpired =
        now > session.exam.endTime ||
        (timeLimitEndedAt !== null && now > timeLimitEndedAt);
      if (!isExpired) continue;

      await this.markSessionSubmitted(session.id, ['in_progress', 'paused']);
    }
  }

  private async settleResultsForClasses(classIds: number[], examId?: number) {
    const uniqueClassIds = Array.from(new Set(classIds.filter((id) => Number.isFinite(id))));
    for (const classId of uniqueClassIds) {
      await this.settleExpiredStartedSessionsForResults(classId, examId);
      await this.settleAbsentSessionsForResults(classId, examId);
    }
  }

  async getResults(actor: TeacherActor, classId?: number, examId?: number, page?: number, limit?: number, date?: string) {
    const dateWhere = resultDateWhere(date);
    if (classId !== undefined) {
      await ensureClassAccess(this.prisma, actor, classId);
    }
    if (examId !== undefined) {
      await ensureExamAccess(this.prisma, actor, examId);
    }
    if (classId === undefined && examId === undefined) {
      return [];
    }

    let examClassIds =
      classId !== undefined
        ? [classId]
        : (
            await this.prisma.examClass.findMany({
              where: { examId },
              select: { classId: true },
            })
          ).map((row) => row.classId);
    if (classId === undefined && !isAdminRole(actor.role)) {
      const accessible = await this.prisma.teacherClass.findMany({
        where: { teacherId: actor.id, classId: { in: examClassIds } },
        select: { classId: true },
      });
      examClassIds = accessible.map((row) => row.classId);
      if (examClassIds.length === 0) {
        return [];
      }
    }
    await this.settleResultsForClasses(examClassIds, examId);

    const where: Prisma.ExamSessionWhereInput = {
      ...dateWhere,
      ...(classId !== undefined
        ? {
            student: { classes: { some: { classId } } },
            exam: { examClasses: { some: { classId } } },
          }
        : {
            student: { classes: { some: { classId: { in: examClassIds } } } },
            exam: { examClasses: { some: { classId: { in: examClassIds } } } },
          }),
      ...(examId !== undefined ? { examId } : {}),
    };
    const include = {
      student: {
        select: {
          id: true,
          studentId: true,
          name: true,
          classes: {
            select: { class: { select: { id: true, name: true } } },
            orderBy: { classId: 'asc' as const },
          },
        },
      },
      exam: { select: { id: true, title: true, kind: true, startTime: true, examClasses: { select: { classId: true } } } },
      answers: {
        select: {
          aiScore: true,
          aiModel: true,
          writingScore: true,
          cefrLevel: true,
          rubricSubscores: true,
          question: {
            select: { id: true, type: true, orderNum: true, maxPoints: true },
          },
        },
      },
    };
    const orderBy: Prisma.ExamSessionOrderByWithRelationInput[] = [
      { student: { studentId: 'asc' } },
      { exam: { title: 'asc' } },
      { submittedAt: 'desc' },
    ];

    if (page === undefined && limit === undefined) {
      const rows = await this.prisma.examSession.findMany({ where, include, orderBy });
      return mapSessionsWithReviewFlags(rows);
    }

    const p = page || 1;
    const l = limit || 20;
    const skip = (p - 1) * l;

    const [items, total] = await Promise.all([
      this.prisma.examSession.findMany({
        where,
        include,
        orderBy,
        skip,
        take: l,
      }),
      this.prisma.examSession.count({ where }),
    ]);

    return {
      items: mapSessionsWithReviewFlags(items),
      total,
      page: p,
      limit: l,
      totalPages: Math.ceil(total / l),
    };
  }
}
