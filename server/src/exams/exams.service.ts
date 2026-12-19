import { ENGLISH, isEfl } from '../writing/efl-model';
import { withoutScaffolds } from '../writing/practice-scaffolds';
import { ServiceUnavailableException } from '@nestjs/common';
import { teacherSessionWhere } from '../auth/session-access';
import { selectWritingRuns, type RunSelection } from './run-selection';
import { applyRunDefinition, runQuestions, createRunDefinition } from './run-definition';
import { resultDateWhere } from './result-date.util';
import { adviceLimitFor, parseAiSettings, resolveRunAiSettings } from '../writing/ai-settings';
import { Injectable, BadRequestException, NotFoundException, Inject, forwardRef, Logger } from '@nestjs/common';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import { corpusAvailable } from '../writing/corpus/corpus-access';
import { computeTimeRemainingSeconds } from './exam-time.util';
import { questionDeadline, questionStartsAt } from './question-time.util';
import { mapSessionsWithReviewFlags } from './sessionReviewFlags';
import { assertClassOpen, assertClassesOpen, assertPublishedToClass, openClassesOrThrow } from '../identity/class-platform';
import {
  ensureClassAccess,
  ensureExamAccess,
  ensureExamManageAccess,
  ensureClassManageAccess,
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
  const matches = String(input || '').trim().match(/\p{Script=Han}|[A-Za-z]+(?:[-'][A-Za-z]+)*/gu);
  return matches ? matches.length : 0;
}

function hasAnswerContent(input: string | null | undefined): boolean {
  return String(input ?? '').trim().length > 0;
}

function isWritingQuestionType(type: string | null | undefined): boolean {
  return ['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'].includes(String(type));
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

  private async markSessionSubmitted(sessionId: number, allowedStatuses: string[] = ['in_progress'], reason = 'timeout') {
    const result = await this.prisma.examSession.updateMany({
      where: { id: sessionId, status: { in: allowedStatuses } },
      data: { status: 'submitted', submittedAt: new Date(), submissionReason: reason },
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
    const permitted = actor.role === 'admin' ? null : new Set((await this.prisma.teacherClass.findMany({ where: { teacherId: actor.id, class: { deletedAt: null } }, select: { classId: true } })).map(row => row.classId));
    const include = {
      creator: { select: { id: true, name: true } },
      examClasses: { include: { class: { select: { id: true, name: true } } } },
      _count: { select: { questions: true, sessions: { where: await teacherSessionWhere(this.prisma, actor) } } },
    };
    const decorate = <T extends { examClasses: Array<{ classId: number }> }>(rows: T[]) => rows.map(row => ({ ...row, canManage: permitted === null || row.examClasses.length > 0 && row.examClasses.every(item => permitted.has(item.classId)), examClasses: permitted === null ? row.examClasses : row.examClasses.filter(item => permitted.has(item.classId)) }));
    const orderBy: any = { createdAt: 'desc' };

    if (page === undefined && limit === undefined) {
      return decorate(await this.prisma.exam.findMany({ where, include, orderBy }));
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
    return { items: decorate(items), total, page: p, limit: l, totalPages: Math.ceil(total / l) };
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
    const row = await this.prisma.exam.findFirst({
      where: { id, deletedAt: null },
      include: {
        questions: { orderBy: { orderNum: 'asc' } },
        examClasses: { where: actor.role === 'admin' ? {} : { class: { teachers: { some: { teacherId: actor.id } } } }, include: { class: { select: { id: true, name: true } } } },
      },
    });
    let canManage = actor.role === 'admin';
    if (!canManage) { try { await ensureExamManageAccess(this.prisma, actor, id); canManage = true; } catch { /* Shared papers remain readable without cross-class edit rights. */ } }
    return row ? { ...row, canManage } : row;
  }

  async create(data: {
    title: string;
    schoolName?: string;
    folderName?: string;
    instructions?: string;
    aiSettings?: unknown;
    maxRuns?: number;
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
      await ensureClassManageAccess(this.prisma, actor, classId);
    }
    await assertClassesOpen(this.prisma, uniqueClassIds);
    const kind = data.kind === 'practice' ? 'practice' : 'assessment';
    return this.prisma.$transaction(async (tx) => {
      const exam = await tx.exam.create({
        data: {
          title: data.title,
          schoolName: data.schoolName?.trim() ?? '',
          folderName: data.folderName?.trim() ?? '',
          maxRuns: data.maxRuns ?? 1,
          aiSettings: parseAiSettings(data.aiSettings),
          instructions: data.instructions?.trim() || null,
          typeInstructions: data.typeInstructions ?? undefined,
          difficulty: data.difficulty,
          kind,
          timeLimit: kind === 'practice' ? 0 : data.timeLimit,
          startTime: kind === 'practice' ? new Date(0) : parseTeacherExamDate(data.startTime),
          endTime: kind === 'practice' ? new Date(0) : parseTeacherExamDate(data.endTime),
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
      schoolName: string;
      folderName: string;
      instructions: string;
      aiSettings: unknown;
      maxRuns: number;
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
    await ensureExamManageAccess(this.prisma, actor, id);

    const { classIds, typeInstructions, aiSettings, ...rest } = data;
    const currentExam = await this.prisma.exam.findUniqueOrThrow({ where: { id }, select: { status: true, kind: true, timeLimit: true } });
    if (data.kind && data.kind !== currentExam.kind && await this.prisma.examSession.count({ where: { examId: id } })) throw new BadRequestException('此卷已有作答紀錄，請複製考卷後變更測驗／練習模式');
    if (currentExam.status === 'published' && currentExam.kind !== 'practice' && data.timeLimit !== undefined && data.timeLimit !== currentExam.timeLimit) {
      throw new BadRequestException('請先將考卷改回草稿，再修改總時間');
    }
    const shouldPublish = data.status === 'published' || (currentExam.status === 'published' && data.status !== 'draft' && data.status !== 'closed');
    const updateData: any = {
      ...rest,
      ...(aiSettings !== undefined ? { aiSettings: parseAiSettings(aiSettings) } : {}),
      ...(data.instructions !== undefined ? { instructions: data.instructions.trim() || null } : {}),
      ...(typeInstructions !== undefined ? { typeInstructions: typeInstructions ?? Prisma.DbNull } : {}),
    };
    if (updateData.status === 'published') delete updateData.status;
    if (data.startTime) updateData.startTime = parseTeacherExamDate(data.startTime);
    if (data.endTime) updateData.endTime = parseTeacherExamDate(data.endTime);
    if (data.kind !== undefined) {
      updateData.kind = data.kind === 'practice' ? 'practice' : 'assessment';
    }

    const targets = classIds === undefined ? undefined : [...new Set(classIds)].filter(cid => Number.isInteger(cid) && cid > 0);
    if (targets && !targets.length) throw new BadRequestException('至少選擇一個適用班級');
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM exams WHERE id = ${id} FOR UPDATE`;
      await ensureExamManageAccess(tx, actor, id);
      if (targets) {
        for (const classId of targets) await ensureClassManageAccess(tx, actor, classId);
        // Keeping a class that was closed later is fine; adding a closed class is a new assignment.
        const assigned = new Set((await tx.examClass.findMany({ where: { examId: id }, select: { classId: true } })).map(row => row.classId));
        await assertClassesOpen(tx, targets.filter(classId => !assigned.has(classId)));
        await tx.examClass.deleteMany({ where: { examId: id } });
        await tx.examClass.createMany({ data: targets.map(classId => ({ examId: id, classId })) });
      }
      const updated = await tx.exam.update({ where: { id }, data: updateData, include: { examClasses: { include: { class: { select: { id: true, name: true } } } } } });
      return shouldPublish ? this.publishWithin(tx, id, actor) : updated;
    });
  }

  async delete(id: number, actor: TeacherActor) {
    await ensureExamManageAccess(this.prisma, actor, id);
    return this.prisma.exam.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  async copy(id: number, actor: TeacherActor, input: { classIds?: number[]; schoolName?: string; folderName?: string; requestId?: string } = {}) {
    if (actor.role !== 'admin') throw new ForbiddenException('僅管理員可複製至指定班級');
    const targets = [...new Set(input.classIds ?? [])];
    for (const classId of targets) await ensureClassManageAccess(this.prisma, actor, classId);
    await assertClassesOpen(this.prisma, targets);
    if (input.requestId) {
      const previous = await this.prisma.exam.findUnique({ where: { copyRequestId: input.requestId }, include: { examClasses: true } });
      if (previous) {
        if (previous.sourceExamId !== id || previous.createdBy !== actor.id || previous.schoolName !== (input.schoolName?.trim() ?? '') || previous.folderName !== (input.folderName?.trim() ?? '') || JSON.stringify(previous.examClasses.map(row => row.classId).sort()) !== JSON.stringify([...targets].sort())) throw new ConflictException('複製請求內容不同');
        return previous;
      }
    }
    await ensureExamAccess(this.prisma, actor, id);
    const source = await this.prisma.exam.findFirst({
      where: { id, deletedAt: null },
      include: {
        examClasses: true,
        questions: { orderBy: { orderNum: 'asc' }, include: { learningMaterial: true } },
      },
    });
    if (!source) throw new NotFoundException('考卷不存在');
    for (const row of source.examClasses) {
      await ensureClassAccess(this.prisma, actor, row.classId);
    }

    return this.prisma.$transaction(async (tx) => {
      if (input.requestId) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.requestId}))`;
        const replay = await tx.exam.findUnique({ where: { copyRequestId: input.requestId }, include: { examClasses: true } });
        if (replay) {
          if (replay.sourceExamId !== id || replay.createdBy !== actor.id || replay.schoolName !== (input.schoolName?.trim() ?? '') || replay.folderName !== (input.folderName?.trim() ?? '') || JSON.stringify(replay.examClasses.map(row => row.classId).sort()) !== JSON.stringify([...targets].sort())) throw new ConflictException('複製請求內容不同');
          return replay;
        }
      }
      if (await tx.class.count({ where: { id: { in: targets }, deletedAt: null } }) !== targets.length) throw new ConflictException('目標班級已停用，請重新選擇');
      const exam = await tx.exam.create({
        data: {
          title: `${source.title}（複製）`,
          sourceExamId: source.id,
          copyRequestId: input.requestId,
          schoolName: input.schoolName?.trim() ?? '',
          folderName: input.folderName?.trim() ?? '',
          instructions: source.instructions,
          aiSettings: parseAiSettings(source.aiSettings),
          maxRuns: source.maxRuns,
          typeInstructions: source.typeInstructions ?? undefined,
          difficulty: source.difficulty,
          kind: source.kind,
          timeLimit: source.timeLimit,
          startTime: source.startTime,
          endTime: source.endTime,
          status: 'draft',
          createdBy: actor.id,
          examClasses: {
            create: targets.map(classId => ({ classId })),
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
              ...(q.learningMaterial ? { learningMaterial: { create: { exampleZh: q.learningMaterial.exampleZh, explanations: q.learningMaterial.explanations ?? [], version: 1 } } } : {}),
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

  private async publishWithin(tx: Prisma.TransactionClient, id: number, actor: TeacherActor) {
    const exam = await tx.exam.findFirst({ where: { id, deletedAt: null }, include: { questions: { orderBy: { orderNum: 'asc' }, include: { learningMaterial: true } } } });
    if (!exam) throw new NotFoundException('考卷不存在或已移除');
    const classIds = await openClassesOrThrow(tx, (await tx.examClass.findMany({ where: { examId: id }, select: { classId: true } })).map(row => row.classId));
    if (!exam.questions.length) throw new BadRequestException('考卷尚未建立題目，無法發放');
    if (exam.kind !== 'practice' && exam.endTime <= exam.startTime) throw new BadRequestException('結束時間須晚於開始時間');
    if (exam.kind !== 'practice' && (exam.questions.some(question => !question.timeLimit) || exam.questions.reduce((sum, question) => sum + (question.timeLimit ?? 0), 0) !== exam.timeLimit)) throw new BadRequestException('請設定每題時間，各題總和須等於考卷總時間');
    const version = exam.publishedVersion + 1;
    await tx.examPublicationVersion.create({ data: { examId: id, version, createdBy: actor.id, classIds, content: createRunDefinition({ ...exam, status: 'published', publishedVersion: version }) } });
    return tx.exam.update({ where: { id }, data: { status: 'published', publishedVersion: version } });
  }
  async publish(id: number, actor: TeacherActor) {
    await ensureExamManageAccess(this.prisma, actor, id);
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM exams WHERE id = ${id} FOR UPDATE`;
      await ensureExamManageAccess(tx, actor, id);
      return this.publishWithin(tx, id, actor);
    });
  }

  async unpublish(id: number, actor: TeacherActor) {
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM exams WHERE id = ${id} FOR UPDATE`;
      await ensureExamManageAccess(tx, actor, id);
      const exam = await tx.exam.findFirst({ where: { id, deletedAt: null } });
      if (!exam) throw new NotFoundException('考卷不存在或已移除');
      if (exam.status !== 'published') {
        throw new BadRequestException('僅已發放之考卷可取消發放');
      }

      const runs = await tx.examSession.findMany({
        where: { examId: id, status: { in: ['in_progress', 'paused'] }, submittedAt: null },
        select: { startedAt: true, definition: { select: { content: true } } },
      });
      const now = new Date();
      const active = runs.some(run => {
        // Use the student's published limits even if the teacher has since edited the exam.
        const saved = run.definition?.content as { exam?: { kind?: string; timeLimit?: number; endTime?: string } } | undefined;
        const limits = saved?.exam;
        if ((limits?.kind ?? exam.kind) === 'practice') return true;
        return computeTimeRemainingSeconds(
          run.startedAt, limits?.timeLimit ?? exam.timeLimit, now, limits?.endTime ?? exam.endTime,
        ) > 0;
      });
      if (active) {
        throw new BadRequestException('仍有學生作答中或暫停中，請等學生交卷或作答時間結束後再取消發放。');
      }
      return tx.exam.update({ where: { id }, data: { status: 'draft' } });
    });
  }

  async startSession(studentId: number, examId: number, requestId?: string, selectedClassId?: number) {
    return this.startStudentRun(studentId, examId, 'assessment', requestId, selectedClassId);
  }

  async startPracticeSession(studentId: number, examId: number, requestId?: string, selectedClassId?: number) {
    return this.startStudentRun(studentId, examId, 'practice', requestId, selectedClassId);
  }

  async startNewRun(studentId: number, examId: number, requestId: string, selectedClassId?: number) {
    const exam = await this.prisma.exam.findUnique({ where: { id: examId }, select: { kind: true } });
    if (!exam) throw new NotFoundException('考卷不存在');
    return this.startStudentRun(studentId, examId, exam.kind === 'practice' ? 'practice' : 'assessment', requestId, selectedClassId);
  }

  private async startStudentRun(studentId: number, examId: number, kind: 'assessment' | 'practice', requestId?: string, selectedClassId?: number) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId, deletedAt: null },
      select: { id: true, feedbackLanguage: true, classes: { where: { removedAt: null, class: { deletedAt: null } }, select: { classId: true } } },
    });
    if (!student) throw new NotFoundException('學生不存在');
    const classIds = student.classes.map(row => row.classId);
    if (!classIds.length) throw new BadRequestException('學生尚未加入任何班級');
    const liveExam = await this.prisma.exam.findFirst({
      where: { id: examId, deletedAt: null, examClasses: { some: { classId: { in: classIds } } } },
      include: { examClasses: { where: { classId: { in: classIds } }, select: { classId: true } }, questions: { orderBy: { orderNum: 'asc' }, include: { learningMaterial: true } } },
    });
    if (!liveExam) throw new NotFoundException('考卷不存在或未分配給此班級');
    if (liveExam.status !== 'published') throw new BadRequestException('考卷未開放');
    const publication = liveExam.publishedVersion ? await this.prisma.examPublicationVersion.findUnique({ where: { examId_version: { examId, version: liveExam.publishedVersion } } }) : null;
    const saved = publication?.content as unknown as { exam: Record<string, unknown>; questions: unknown[] } | undefined;
    const exam = saved ? { ...liveExam, ...saved.exam, examClasses: liveExam.examClasses, questions: saved.questions, startTime: new Date(String(saved.exam.startTime)), endTime: new Date(String(saved.exam.endTime)) } as typeof liveExam : liveExam;
    if (exam.kind !== kind) throw new BadRequestException('請使用對應的測驗或練習入口');
    if (exam.status !== 'published') throw new BadRequestException('考卷未開放');
    if (!exam.questions.length) throw new BadRequestException('考卷尚未建立題目');
    const now = new Date();
    if (kind === 'assessment' && (now < exam.startTime || now > exam.endTime)) throw new BadRequestException('不在考試時間內');

    const session = await this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'writing-run:' + studentId + ':' + examId}))`;
      // Allow concurrent starts but serialize them with unpublish and republish.
      const current = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM exams WHERE id = ${examId} AND status = 'published'
          AND deleted_at IS NULL AND published_version = ${liveExam.publishedVersion} FOR SHARE`;
      if (!current.length) throw new ConflictException('考卷已停止發放或版本已更新，請重新整理');
      if (requestId) {
        const previous = await tx.examSession.findUnique({ where: { startRequestId: requestId }, include: { exam: true, answers: true } });
        if (previous) {
          if (previous.studentId !== studentId || previous.examId !== examId) throw new ForbiddenException('作答請求不屬於此學生或試卷');
          if (selectedClassId && selectedClassId !== previous.classId) throw new ConflictException('同一作答請求不能更換班級');
          return previous;
        }
      }
      const latest = await tx.examSession.findFirst({ where: { studentId, examId }, orderBy: { attemptNo: 'desc' }, include: { exam: true, answers: true } });
      if (latest && ['in_progress', 'paused'].includes(latest.status) && !latest.submittedAt) {
        if (selectedClassId && latest.classId && selectedClassId !== latest.classId) throw new ConflictException('請先完成目前班級的作答場次，再開始其他班級');
        return latest;
      }
      if (latest && !requestId && (latest.submittedAt || ['submitted', 'graded'].includes(latest.status))) throw new BadRequestException(kind === 'practice' ? '此練習已送出，請至成績頁查看批改結果' : '已完成此考試');
      const eligibleClasses = exam.examClasses.map(row => row.classId);
      if (selectedClassId && !eligibleClasses.includes(selectedClassId)) throw new ForbiddenException('此班級未指派此卷或學生不屬於此班級');
      if (!selectedClassId && eligibleClasses.length !== 1) throw new BadRequestException('請選擇本次作答所屬班級');
      const classId = selectedClassId ?? eligibleClasses[0];
      await assertClassOpen(tx, classId);
      assertPublishedToClass(publication?.classIds, classId);
      const aiSettingsSnapshot = {
        ...resolveRunAiSettings(exam.aiSettings, student.feedbackLanguage),
        // Practice sets use per-criterion scaffolds with AI advice; the EFL flow stays on pre/post tests.
        ...(exam.kind !== 'practice' && exam.questions.some(q => ENGLISH.has(q.type)) ? { policy: 'efl-v2' } : {}),
      };
      if (latest?.status === 'pending') return tx.examSession.update({ where: { id: latest.id }, data: { status: 'in_progress', startedAt: now, classId, definition: { create: { content: createRunDefinition(exam) } }, aiSettingsSnapshot, ...(requestId ? { startRequestId: requestId } : {}) }, include: { exam: true, answers: true } });
      const count = await tx.examSession.count({ where: { studentId, examId } });
      if (count >= exam.maxRuns) throw new BadRequestException('已達本卷作答場次上限');
      return tx.examSession.create({
        data: { studentId, examId, attemptNo: (latest?.attemptNo ?? 0) + 1, startRequestId: requestId, status: 'in_progress', startedAt: now, classId, definition: { create: { content: createRunDefinition(exam) } }, aiSettingsSnapshot },
        include: { exam: true, answers: true },
      });
    });
    await applyRunDefinition(this.prisma, session);
    const definitionQuestions = await runQuestions(this.prisma, session.id, exam.questions);
    const timeRemainingSeconds = kind === 'practice' ? Math.max(0, session.exam.timeLimit) * 60 : computeTimeRemainingSeconds(session.startedAt, session.exam.timeLimit, now, session.exam.endTime);
    if (kind === 'assessment' && timeRemainingSeconds <= 0 && ['in_progress', 'paused'].includes(session.status)) {
      await this.markSessionSubmitted(session.id, ['in_progress', 'paused']);
      throw new BadRequestException('作答時間已結束，系統已自動交卷');
    }
    const settings = parseAiSettings(session.aiSettingsSnapshot ?? exam.aiSettings);
    // A corpus lookup failure (for example the table not migrated yet) must never block a practice start.
    const corpusOffered = await corpusAvailable(this.prisma, session).catch((error: unknown) => {
      new Logger(ExamsService.name).warn(`Could not check the corpus for session ${session.id}: ${error instanceof Error ? error.message : error}`);
      return false;
    });
    const studentSession = { ...session, exam: { ...session.exam, aiSettings: undefined }, aiSettingsSnapshot: { revisionLimit: adviceLimitFor(session.exam.kind, settings), scoreLimit: settings.scoreLimit, feedbackLanguage: settings.feedbackLanguage, corpusAvailable: corpusOffered } };
    // Teacher scaffolds are released one activity at a time by /writing/sessions/:id/activities, never in bulk.
    const questions = definitionQuestions.map(({ answer: _referenceAnswer, learningMaterial: _learningMaterial, ...question }) =>
      withoutScaffolds(question, isEfl(session.aiSettingsSnapshot) && ENGLISH.has(question.type)));
    return { session: studentSession, questions, timeLimit: session.exam.timeLimit, timeRemainingSeconds, serverNow: Date.now(), kind };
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
    await applyRunDefinition(this.prisma, session);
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
    const currentQuestion = await this.prisma.question.findUnique({
      where: { id: questionId },
      select: { id: true, examId: true, type: true },
    });
    const question = (await runQuestions(this.prisma, sessionId, currentQuestion ? [currentQuestion] : [])).find(row => row.id === questionId);
    if (!question || question.examId !== session.examId) {
      throw new BadRequestException('題目不屬於此考卷');
    }
    if (!isPractice) {
      const liveOrderedQuestions = await this.prisma.question.findMany({
        where: { examId: session.examId },
        orderBy: { orderNum: 'asc' },
        select: { id: true, timeLimit: true },
      });
      const orderedQuestions = await runQuestions(this.prisma, sessionId, liveOrderedQuestions);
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
    const save = async (db: Prisma.TransactionClient) => {
      const existingAnswer = await db.answer.findUnique({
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

      const row = await db.answer.upsert({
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
        await db.examSession.update({
          where: { id: sessionId },
          data: {
            answeredQuestionCount: {
              increment: 1,
            },
          },
        });
      } else if (hadAnswerBefore && !hasAnswerNow) {
        await db.examSession.updateMany({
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
    };
    if (!isPractice || !isEfl(session.aiSettingsSnapshot)) return save(this.prisma);
    return this.prisma.$transaction(async tx=>{
      const active=await tx.$queryRaw<{id:number}[]>`SELECT id FROM exam_sessions WHERE id=${sessionId} AND status='in_progress' FOR UPDATE`;
      if (!active.length) throw new ConflictException('場次已結束。');
      const trail=await tx.writingEflTrail.findUnique({where:{sessionId_questionId:{sessionId,questionId}}});
      if (trail && (['completed','independent','review'].includes(trail.status)||(trail.expiresAt && trail.expiresAt>new Date()))) {
        const previous=await tx.answer.findUnique({where:{sessionId_questionId:{sessionId,questionId}}});
        if (previous?.content===normalizedContent) return previous;
        throw new ConflictException('作答已送出，無法修改。');
      }
      return save(tx);
    });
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
    await applyRunDefinition(this.prisma, session);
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

    const liveQuestions = await this.prisma.question.findMany({
      where: { examId: session.examId },
      select: { id: true, type: true },
    });
    const questions = await runQuestions(this.prisma, sessionId, liveQuestions);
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
    tx: Prisma.TransactionClient,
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
    const liveQuestionRows = await tx.question.findMany({
      where: { examId },
      select: { id: true, type: true },
    });
    const questionRows = await runQuestions(tx, sessionId, liveQuestionRows);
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
  }

  private submissions = 0;
  private readonly waiting: Array<()=>void> = [];
  async submitExam(...args: Parameters<ExamsService['commitSubmission']>) {
    if (this.submissions >= 6) {
      if(this.waiting.length>=600) throw new ServiceUnavailableException();
      await new Promise<void>(resolve=>this.waiting.push(resolve));
    } else this.submissions++;
    try { return await this.commitSubmission(...args); }
    finally {
      const next=this.waiting.shift();
      if(next) next(); else this.submissions--;
    }
  }
  private async commitSubmission(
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
    await applyRunDefinition(this.prisma, existing);
    if (!existing) throw new NotFoundException('考試工作階段不存在');
    if (existing.studentId !== studentId) {
      throw new ForbiddenException('無權存取此考試工作階段');
    }
    if (existing.status === 'submitted' || existing.status === 'graded' || existing.submittedAt) {
      return this.prisma.examSession.findUniqueOrThrow({where:{id:sessionId}});
    }
    if (existing.status !== 'in_progress') {
      throw new BadRequestException('目前狀態無法交卷');
    }

    const liveOrderedQuestions = existing.exam.kind === 'practice' ? [] : await this.prisma.question.findMany({
      where: { examId: existing.examId },
      orderBy: { orderNum: 'asc' },
      select: { id: true, timeLimit: true },
    });
    const orderedQuestions = await runQuestions(this.prisma, sessionId, liveOrderedQuestions);
    const onTimeAnswers = answers?.filter((answer) => {
      const deadline = questionDeadline(existing.startedAt, orderedQuestions, Number(answer.questionId));
      const startsAt = questionStartsAt(existing.startedAt, orderedQuestions, Number(answer.questionId));
      return (startsAt === null || Date.now() >= startsAt) && (deadline === null || Date.now() <= deadline + 5000);
    });
    const timedOut = existing.exam.kind !== 'practice' && existing.startedAt && Date.now() >= Math.min(existing.startedAt.getTime() + existing.exam.timeLimit * 60_000, existing.exam.endTime.getTime());
    const submitted = await this.prisma.$transaction(async tx => {
      const claim = await tx.examSession.updateMany({
        where: { id: sessionId, status: 'in_progress' },
        data: { status: 'submitted', submittedAt: new Date(), submissionReason: timedOut ? 'timeout' : 'manual' },
      });
      if (!claim.count) return false;
      if (existing.exam.kind==='practice' && isEfl(existing.aiSettingsSnapshot)) {
        // Each activity already verified and saved its answer. Do not overwrite it from the final payload.
        const done=await tx.writingEflTrail.findMany({where:{sessionId,status:{in:['completed','independent']}},select:{questionId:true}});
        if (!orderedQuestions.length || orderedQuestions.some(q=>!done.some(row=>row.questionId===q.id)))
          throw new ConflictException('請先完成所有練習活動。');
      } else await this.upsertAnswersBeforeSubmit(tx, sessionId, existing.examId, onTimeAnswers);
      await tx.examSession.updateMany({ where: { id: sessionId, answeredQuestionCount: 0, resultFlag: null }, data: { resultFlag: 'blank' } });
      return true;
    }, {maxWait:20000,timeout:10000});
    if (!submitted) {
      throw new BadRequestException('已交卷');
    }

    this.queueSubmittedSessionScoring(sessionId);
    const session = await this.prisma.examSession.findUniqueOrThrow({ where: { id: sessionId } });
    await applyRunDefinition(this.prisma, session);

    return session;
  }

  private async settleAbsentSessionsForResults(classId: number, examId?: number) {
    const now = new Date();
    const exams = await this.prisma.exam.findMany({
      where: {
        kind: { not: 'practice' },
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
      where: { deletedAt: null, classes: { some: { classId, removedAt: null, class: { deletedAt: null } } } },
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
            writingScore: ['general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'].includes(question.type) ? 0 : null,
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
          kind: { not: 'practice' },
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
      await applyRunDefinition(this.prisma, session);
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

  async getResults(actor: TeacherActor, classId?: number, examId?: number, page?: number, limit?: number, date?: string, selection?: RunSelection) {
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

    let where: Prisma.ExamSessionWhereInput = {
      ...dateWhere,
      AND: [await teacherSessionWhere(this.prisma, actor, examClassIds)],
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
    where = await selectWritingRuns(this.prisma, where, selection);
    const include = {
      student: {
        select: {
          id: true,
          studentId: true,
          name: true,
          deletedAt: true,
          classes: {
            where: { classId: { in: examClassIds } },
            select: { class: { select: { id: true, name: true } } },
            orderBy: { classId: 'asc' as const },
          },
        },
      },
      exam: { select: { id: true, title: true, kind: true, startTime: true, examClasses: { select: { classId: true } } } },
      eflTrails: { where: { status: 'review' }, select: { questionId: true } },
      answers: {
        select: {
          questionId: true,
          sessionId: true,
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
      await Promise.all(rows.map(row => applyRunDefinition(this.prisma, row)));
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

    await Promise.all(items.map(row => applyRunDefinition(this.prisma, row)));
    return {
      items: mapSessionsWithReviewFlags(items),
      total,
      page: p,
      limit: l,
      totalPages: Math.ceil(total / l),
    };
  }
}
