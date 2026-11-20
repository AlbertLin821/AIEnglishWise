import { teacherSessionWhere, ensureSessionAccess } from '../auth/session-access';
import { applyRunDefinition, runQuestions } from '../exams/run-definition';
import { resultDateWhere } from '../exams/result-date.util';
import { selectWritingRuns, type RunSelection } from '../exams/run-selection';
import { ConflictException } from '@nestjs/common';
import { parseAiSettings, hasSingleLanguageFeedback } from './ai-settings';
import { writingVersions } from './writing-versions';
import { buildPracticeRevisionPrompt } from '../scoring/writing-prompts';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import { AI_USAGE_FEATURES } from './writing-telemetry.events';
import {
  computeWritingTaskMetrics,
  metricsToCsvRow,
  WRITING_METRICS_CSV_HEADER,
} from './writing-task-metrics.util';
import {
  classifyAiFeedbackTypes,
  computeWordDiffStats,
} from './writing-text-diff.util';
import {
  ensureClassAccess,
  ensureExamAccess,
  ensureStudentAccess,
  type TeacherActor,
} from '../auth/access';

function countEnglishWords(input: string): number {
  const matches = String(input || '').trim().match(/[A-Za-z]+(?:[-'][A-Za-z]+)*/g);
  return matches ? matches.length : 0;
}

@Injectable()
export class WritingPracticeService {
  constructor(
    private prisma: PrismaService,
    private scoringService: ScoringService,
  ) {}

  private async assertPracticeSession(sessionId: number, studentId: number) {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: { exam: true },
    });
    await applyRunDefinition(this.prisma, session);
    if (!session) throw new NotFoundException('練習工作階段不存在');
    if (session.studentId !== studentId) {
      throw new ForbiddenException('無權存取此練習工作階段');
    }
    if (session.exam.kind !== 'practice') {
      throw new BadRequestException('僅練習模式可使用此功能');
    }
    if (session.status !== 'in_progress') {
      throw new BadRequestException('練習已結束，請重新開始');
    }
    return session;
  }

  versions(sessionId: number, questionId: number, actor: TeacherActor, cursor?: string) {
    return writingVersions(this.prisma, actor, sessionId, questionId, cursor);
  }

  private async upsertAnswer(sessionId: number, questionId: number, content: string) {
    const normalized = String(content ?? '');
    const wordCount = countEnglishWords(normalized);
    return this.prisma.answer.upsert({
      where: { sessionId_questionId: { sessionId, questionId } },
      update: { content: normalized, wordCount },
      create: {
        sessionId,
        questionId,
        content: normalized,
        wordCount,
      },
    });
  }

  private publicRevision(row: { id: number; requestId: string; round: number; status: string; feedback: string | null; inputContent: string; usageLogId: number | null; model: string | null }) {
    return { id: row.id, requestId: row.requestId, round: row.round, status: row.status, feedback: row.feedback,
      inputContent: row.inputContent, aiUsageLogId: row.usageLogId, model: row.model };
  }

  async revisionState(sessionId: number, studentId: number, questionId: number) {
    const session = await this.assertPracticeSession(sessionId, studentId);
    const currentQuestion = await this.prisma.question.findFirst({ where: { id: questionId, examId: session.examId } });
    const question = (await runQuestions(this.prisma, sessionId, currentQuestion ? [currentQuestion] : [])).find(row => row.id === questionId);
    if (!question) throw new BadRequestException('題目不屬於此練習卷');
    const settings = parseAiSettings(session.aiSettingsSnapshot ?? session.exam.aiSettings);
    const rows = await this.prisma.aiRevisionAttempt.findMany({
      where: { sessionId, questionId, status: { in: ['pending', 'succeeded'] } },
      orderBy: { round: 'asc' },
    });
    const active = rows.filter((row) => row.status === 'succeeded' || row.createdAt.getTime() > Date.now() - 600000);
    const scoreRows = await this.prisma.aiUsageLog.findMany({
      where: { sessionId, questionId, featureType: AI_USAGE_FEATURES.AI_SCORE },
      orderBy: { createdAt: 'asc' },
    });
    const recentScores = scoreRows.filter((row) => row.aiResponse != null || row.createdAt.getTime() > Date.now() - 600000);
    const accepted = await this.prisma.aiUsageLog.findMany({ where: { sessionId, questionId, featureType: AI_USAGE_FEATURES.AI_REVISION, adopted: true }, select: { id: true } });
    const acceptedIds = new Set(accepted.map(row => row.id));
    return { limit: settings.revisionLimit, used: active.filter((row) => row.status === 'succeeded').length,
      pending: active.some((row) => row.status === 'pending'),
      scoreLimit: settings.scoreLimit, scoreUsed: recentScores.filter((row) => row.aiResponse != null).length,
      scorePending: recentScores.some((row) => row.aiResponse == null),
      history: active.filter((row) => row.status === 'succeeded').map((row) => ({ ...this.publicRevision(row), adopted: row.usageLogId != null && acceptedIds.has(row.usageLogId) })) };
  }

  async aiRevision(sessionId: number, studentId: number, questionId: number, content: string, requestId: string) {
    if (!content.trim()) throw new BadRequestException('請先輸入文章');
    const session = await this.assertPracticeSession(sessionId, studentId);
    const currentQuestion = await this.prisma.question.findFirst({ where: { id: questionId, examId: session.examId } });
    const question = (await runQuestions(this.prisma, sessionId, currentQuestion ? [currentQuestion] : [])).find(row => row.id === questionId);
    if (!question) throw new BadRequestException('題目不屬於此練習卷');
    // Only reserve the round inside the transaction; never hold a database lock while calling AI.
    const reservation = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id = ${sessionId} FOR UPDATE`;
      const current = await tx.examSession.findUniqueOrThrow({ where: { id: sessionId } });
      if (current.status !== 'in_progress') throw new BadRequestException('練習已結束');
      const settings = parseAiSettings(current.aiSettingsSnapshot ?? session.exam.aiSettings);
      if (current.aiSettingsSnapshot == null) await tx.examSession.update({
        where: { id: sessionId }, data: { aiSettingsSnapshot: settings },
      });
      await tx.aiRevisionAttempt.updateMany({
        where: { sessionId, questionId, status: 'pending', createdAt: { lt: new Date(Date.now() - 600000) } },
        data: { status: 'failed', completedAt: new Date() },
      });
      const existing = await tx.aiRevisionAttempt.findUnique({
        where: { sessionId_questionId_requestId: { sessionId, questionId, requestId } },
      });
      if (existing) {
        if (existing.inputContent !== content) throw new ConflictException('重送請求內容不同');
        if (existing.status === 'failed') throw new ConflictException('這次請求已失敗，請重新送出');
        return { attempt: existing, cached: true, settings };
      }
      const prior = await tx.aiRevisionAttempt.findMany({
        where: { sessionId, questionId, status: { in: ['pending', 'succeeded'] } }, orderBy: { round: 'asc' },
      });
      if (prior.some((row) => row.status === 'pending')) throw new ConflictException('AI 建議正在產生中');
      if (prior.length >= settings.revisionLimit) throw new BadRequestException('AI 建議次數已用完');
      const previous = prior[prior.length - 1];
      const prompt = buildPracticeRevisionPrompt({
        questionType: question.type, promptText: question.content, studentAnswer: content,
        word1: question.word1, word2: question.word2,
        teacherPrompt: settings.revisionPrompts[prior.length], feedbackLanguage: settings.feedbackLanguage,
        teacherTopic: settings.revisionTopics[prior.length],
        previousRevision: previous ? { inputContent: previous.inputContent, feedback: previous.feedback } : undefined,
      });
      await tx.answer.upsert({
        where: { sessionId_questionId: { sessionId, questionId } },
        update: { content, wordCount: countEnglishWords(content) },
        create: { sessionId, questionId, content, wordCount: countEnglishWords(content) },
      });
      const attempt = await tx.aiRevisionAttempt.create({ data: {
        sessionId, questionId, requestId, round: prior.length + 1, inputContent: content, promptSnapshot: prompt,
      } });
      return { attempt, cached: false, settings };
    });
    if (reservation.cached) return this.publicRevision(reservation.attempt);
    const attempt = reservation.attempt;
    try {
      const validate = (result: { feedback: string }) => {
      const feedback = result.feedback;
      if (!feedback?.trim() || feedback === 'AI 已完成評分。') throw new BadRequestException('AI 未回傳有效建議');
      const language = reservation.settings.feedbackLanguage;
      if (language === 'en-vi' && (!/EN:\s*\S/i.test(feedback) || !/VI:\s*\S/i.test(feedback))) {
        throw new BadRequestException('AI 未回傳完整英文與越南語建議，請重試');
      }
      if (['zh-TW', 'en', 'vi'].includes(language) && !hasSingleLanguageFeedback(feedback, language)) throw new BadRequestException('AI 未依指定語言回傳完整建議，請重試');
      };
      const result = await this.scoringService.scoreAI(attempt.promptSnapshot, validate);
      validate(result);
      const feedback = result.feedback;
      return await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.aiRevisionAttempt.updateMany({
          where: { id: attempt.id, status: 'pending' },
          data: { status: 'succeeded', feedback, model: result.model, completedAt: new Date() },
        });
        if (claimed.count !== 1) throw new ConflictException('這次請求已逾時，請重試');
        const usage = await tx.aiUsageLog.create({ data: {
          sessionId, questionId, featureType: AI_USAGE_FEATURES.AI_REVISION,
          inputContent: content, aiResponse: feedback, studentTextBefore: content,
          adoptedChanges: { aiFeedbackTypes: classifyAiFeedbackTypes(feedback), revisionRound: attempt.round },
        } });
        const saved = await tx.aiRevisionAttempt.update({ where: { id: attempt.id }, data: { usageLogId: usage.id } });
        return this.publicRevision(saved);
      });
    } catch (error) {
      await this.prisma.aiRevisionAttempt.updateMany({
        where: { id: attempt.id, status: 'pending' }, data: { status: 'failed', completedAt: new Date() },
      });
      if (error instanceof BadRequestException || error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('AI 建議暫時無法完成，未扣除次數。請稍後重試。');
    }
  }

  async aiScore(sessionId: number, studentId: number, questionId: number, content: string) {
    if (!content.trim()) throw new BadRequestException('請先輸入文章');
    const session = await this.assertPracticeSession(sessionId, studentId);
    const currentQuestion = await this.prisma.question.findFirst({
      where: { id: questionId, examId: session.examId },
    });
    const question = (await runQuestions(this.prisma, sessionId, currentQuestion ? [currentQuestion] : [])).find(row => row.id === questionId);
    if (!question) throw new BadRequestException('題目不屬於此練習卷');

    const reservation = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id = ${sessionId} FOR UPDATE`;
      const current = await tx.examSession.findUniqueOrThrow({ where: { id: sessionId } });
      if (current.status !== 'in_progress') throw new BadRequestException('練習已結束');
      const settings = parseAiSettings(current.aiSettingsSnapshot ?? session.exam.aiSettings);
      if (current.aiSettingsSnapshot == null) await tx.examSession.update({
        where: { id: sessionId }, data: { aiSettingsSnapshot: settings },
      });
      await tx.aiUsageLog.deleteMany({ where: {
        sessionId, questionId, featureType: AI_USAGE_FEATURES.AI_SCORE,
        aiResponse: null, createdAt: { lt: new Date(Date.now() - 600000) },
      } });
      const prior = await tx.aiUsageLog.findMany({ where: {
        sessionId, questionId, featureType: AI_USAGE_FEATURES.AI_SCORE,
      } });
      if (prior.some((row) => row.aiResponse == null)) throw new ConflictException('AI 評分正在產生中');
      if (prior.length >= settings.scoreLimit) throw new BadRequestException('AI 評分次數已用完');
      return tx.aiUsageLog.create({ data: {
        sessionId, questionId, featureType: AI_USAGE_FEATURES.AI_SCORE, inputContent: content,
      } });
    });

    try {
    const answer = await this.upsertAnswer(sessionId, questionId, content);
    const priorRevision = await this.prisma.aiUsageLog.findFirst({
      where: {
        sessionId,
        questionId,
        featureType: AI_USAGE_FEATURES.AI_REVISION,
      },
      orderBy: { createdAt: 'asc' },
    });
    const draftText = priorRevision?.inputContent ?? priorRevision?.studentTextBefore ?? content;
    const diff = computeWordDiffStats(draftText, content);

    const graded = await this.scoringService.runPracticeScoreForAnswer(sessionId, answer.id, content);

    const usage = await this.prisma.aiUsageLog.update({
      where: { id: reservation.id }, data: {
        aiResponse: graded.aiFeedback,
        studentTextBefore: draftText,
        studentTextAfter: content,
        adoptedChanges: {
          ...diff,
          rubricSubscores: graded.rubricSubscores ?? null,
          finalAiScore: graded.aiScore,
          finalWritingScore: graded.writingScore,
          finalCefrLevel: graded.cefrLevel,
        } as Prisma.InputJsonValue,
      },
    });

    return {
      aiUsageLogId: usage.id,
      ...graded,
      answerId: answer.id,
      draftDiff: diff,
    };
    } catch (error) {
      await this.prisma.aiUsageLog.deleteMany({ where: { id: reservation.id, aiResponse: null } });
      if (error instanceof BadRequestException || error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('AI 評分暫時無法完成，未扣除次數。請稍後重試。');
    }
  }

  async adoptSuggestion(sessionId: number, studentId: number, usageLogId: number) {
    await this.assertPracticeSession(sessionId, studentId);
    return this.prisma.$transaction(async (tx) => {
      const usage = await tx.aiUsageLog.findUnique({
        where: { id: usageLogId },
      });
      if (!usage || usage.sessionId !== sessionId) {
        throw new NotFoundException('找不到此 AI 建議紀錄');
      }
      if (usage.featureType !== AI_USAGE_FEATURES.AI_REVISION) {
        throw new BadRequestException('僅 AI 建議可標記為已接受');
      }
      const revision = await tx.aiRevisionAttempt.findFirst({ where: { usageLogId, sessionId, questionId: usage.questionId ?? undefined, status: 'succeeded' } });
      if (!revision) throw new BadRequestException('此建議沒有可驗證的伺服器產生紀錄');
      await tx.$queryRaw`SELECT id FROM ai_usage_logs WHERE id = ${usageLogId} FOR UPDATE`;
      const latest = await tx.aiUsageLog.findUniqueOrThrow({ where: { id: usageLogId } });
      if (latest.adopted) return { adopted: true, draftDiff: computeWordDiffStats(latest.studentTextBefore ?? latest.inputContent ?? '', latest.studentTextAfter ?? '') };
      await tx.$queryRaw`SELECT id FROM answers WHERE session_id = ${sessionId} AND question_id = ${usage.questionId} FOR UPDATE`;
      const answer = usage.questionId
        ? await tx.answer.findUnique({
            where: {
              sessionId_questionId: { sessionId, questionId: usage.questionId },
            },
          })
        : null;
      const afterText = answer?.content ?? usage.studentTextBefore ?? '';
      const beforeText = usage.studentTextBefore ?? usage.inputContent ?? '';
      const diff = computeWordDiffStats(beforeText, afterText);
      const existing =
        usage.adoptedChanges && typeof usage.adoptedChanges === 'object'
          ? (usage.adoptedChanges as Record<string, unknown>)
          : {};

      await tx.aiUsageLog.update({
        where: { id: usageLogId },
        data: {
          adopted: true,
          adoptedAt: new Date(),
          studentTextAfter: afterText,
          adoptedChanges: { ...existing, ...diff, uptake: true } as Prisma.InputJsonValue,
        },
      });

      return { adopted: true, draftDiff: diff };
    });
  }

  private buildSessionMetricsRows(session: {
    id: number;
    status: string;
    submittedAt: Date | null;
    answeredQuestionCount: number;
    student: { studentId: string; name: string };
    writingEvents: Array<{
      questionId: number | null;
      eventType: string;
      createdAt: Date;
      payload: unknown;
    }>;
    aiUsageLogs: Array<{
      questionId: number | null;
      featureType: string;
      inputContent: string | null;
      aiResponse: string | null;
      adopted: boolean | null;
      studentTextBefore: string | null;
      studentTextAfter: string | null;
      adoptedChanges: unknown;
      createdAt: Date;
    }>;
    answers: Array<{
      questionId: number;
      content: string | null;
      wordCount: number | null;
      aiScore: unknown;
      aiFeedback: string | null;
      writingScore: unknown;
      cefrLevel: string | null;
      rubricSubscores: unknown;
    }>;
    exam: { questions: Array<{ id: number; orderNum: number }> };
  }) {
    const eventsByQuestion = new Map<number, typeof session.writingEvents>();
    for (const event of session.writingEvents) {
      if (!event.questionId) continue;
      const list = eventsByQuestion.get(event.questionId) ?? [];
      list.push(event);
      eventsByQuestion.set(event.questionId, list);
    }

    const usagesByQuestion = new Map<number, typeof session.aiUsageLogs>();
    for (const usage of session.aiUsageLogs) {
      if (!usage.questionId) continue;
      const list = usagesByQuestion.get(usage.questionId) ?? [];
      list.push(usage);
      usagesByQuestion.set(usage.questionId, list);
    }

    const answersByQuestion = new Map(
      session.answers.map((answer) => [answer.questionId, answer] as const),
    );

    const sessionContext = {
      status: session.status,
      submittedAt: session.submittedAt,
      answeredQuestionCount: session.answeredQuestionCount,
      totalQuestions: session.exam.questions.length,
    };

    return session.exam.questions.map((question) => ({
      orderNum: question.orderNum,
      metrics: computeWritingTaskMetrics(
        question.id,
        (eventsByQuestion.get(question.id) ?? []).map((event) => ({
          eventType: event.eventType,
          createdAt: event.createdAt,
          payload: event.payload,
        })),
        {
          aiUsages: (usagesByQuestion.get(question.id) ?? []).map((usage) => ({
            featureType: usage.featureType,
            inputContent: usage.inputContent,
            aiResponse: usage.aiResponse,
            adopted: usage.adopted,
            studentTextBefore: usage.studentTextBefore,
            studentTextAfter: usage.studentTextAfter,
            adoptedChanges: usage.adoptedChanges,
            createdAt: usage.createdAt,
          })),
          answer: (() => {
            const answer = answersByQuestion.get(question.id);
            if (!answer) return null;
            return {
              content: answer.content,
              wordCount: answer.wordCount,
              aiScore: answer.aiScore != null ? Number(answer.aiScore) : null,
              aiFeedback: answer.aiFeedback,
              writingScore: answer.writingScore != null ? Number(answer.writingScore) : null,
              cefrLevel: answer.cefrLevel,
              rubricSubscores: answer.rubricSubscores,
            };
          })(),
          session: sessionContext,
        },
      ),
    }));
  }

  async getWritingMetrics(studentId: number, examId: number, actor: TeacherActor) {
    await ensureStudentAccess(this.prisma, actor, studentId);
    await ensureExamAccess(this.prisma, actor, examId);

    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: { kind: true },
    });
    if (!exam || exam.kind !== 'practice') {
      return [];
    }

    const session = await this.prisma.examSession.findFirst({
      where: { studentId, examId, AND: [await teacherSessionWhere(this.prisma, actor)] },
      include: {
        student: { select: { studentId: true, name: true } },
        writingEvents: { orderBy: { createdAt: 'asc' } },
        aiUsageLogs: { orderBy: { createdAt: 'asc' } },
        answers: true,
        exam: {
          include: {
            questions: { orderBy: { orderNum: 'asc' }, select: { id: true, orderNum: true } },
          },
        },
      },
    });
    await applyRunDefinition(this.prisma, session);
    if (!session) return [];
    await ensureSessionAccess(this.prisma, actor, session.id);
    return this.buildSessionMetricsRows(session);
  }

  async exportWritingMetricsCsv(studentId: number, examId: number, actor: TeacherActor) {
    const rows = await this.getWritingMetrics(studentId, examId, actor);
    const session = await this.prisma.examSession.findFirst({
      where: { studentId, examId, AND: [await teacherSessionWhere(this.prisma, actor)] },
      include: { student: { select: { studentId: true, name: true } } },
    });
    await applyRunDefinition(this.prisma, session);
    if (!session) {
      return `${WRITING_METRICS_CSV_HEADER}\n`;
    }

    const lines = rows.map((row) =>
      metricsToCsvRow(row.metrics, {
        sessionId: session.id,
        studentId: session.student.studentId,
        studentName: session.student.name,
        orderNum: row.orderNum,
      }),
    );
    return `${WRITING_METRICS_CSV_HEADER}\n${lines.join('\n')}\n`;
  }

  /**
   * Export research metrics for every student session on an exam.
   * Optional classId limits to students enrolled in that class.
   */
  async exportExamWritingMetricsCsv(
    examId: number,
    actor: TeacherActor,
    classId?: number | null,
    date?: string,
    selection?: RunSelection,
  ) {
    await ensureExamAccess(this.prisma, actor, examId);
    if (classId != null && Number.isFinite(classId) && classId > 0) {
      await ensureClassAccess(this.prisma, actor, classId);
    }

    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: { kind: true },
    });
    if (!exam) throw new NotFoundException('考卷不存在');

    const sessionWhere: Prisma.ExamSessionWhereInput = { examId, ...resultDateWhere(date), AND: [await teacherSessionWhere(this.prisma, actor, classId ? [classId] : undefined)] };
    if (classId != null && Number.isFinite(classId) && classId > 0) {
      sessionWhere.student = { classes: { some: { classId } } };
    }

    if (actor.role !== 'admin') {
      const memberships = await this.prisma.teacherClass.findMany({
        where: { teacherId: actor.id, ...(classId ? { classId } : {}) },
        select: { classId: true },
      });
      sessionWhere.student = { classes: { some: { classId: { in: memberships.map(row => row.classId) } } } };
    }

    const sessions = await this.prisma.examSession.findMany({
      where: await selectWritingRuns(this.prisma, sessionWhere, selection),
      include: {
        student: { select: { studentId: true, name: true } },
        writingEvents: { orderBy: { createdAt: 'asc' } },
        aiUsageLogs: { orderBy: { createdAt: 'asc' } },
        answers: true,
        exam: {
          include: {
            questions: { orderBy: { orderNum: 'asc' }, select: { id: true, orderNum: true } },
          },
        },
      },
      orderBy: [{ student: { studentId: 'asc' } }, { id: 'asc' }],
    });

    if (sessions.length === 0) {
      return `${WRITING_METRICS_CSV_HEADER}\n`;
    }

    const lines: string[] = [];
    for (const session of sessions) {
      const rows = this.buildSessionMetricsRows(session);
      for (const row of rows) {
        lines.push(
          metricsToCsvRow(row.metrics, {
            sessionId: session.id,
            studentId: session.student.studentId,
            studentName: session.student.name,
            orderNum: row.orderNum,
          }),
        );
      }
    }

    return `${WRITING_METRICS_CSV_HEADER}\n${lines.join('\n')}\n`;
  }

  /** Raw event / AI-usage / snapshot log for an exam (optional class filter). */
  async exportExamWritingRawLogCsv(
    examId: number,
    actor: TeacherActor,
    classId?: number | null,
    date?: string,
    selection?: RunSelection,
  ) {
    await ensureExamAccess(this.prisma, actor, examId);
    if (classId != null && Number.isFinite(classId) && classId > 0) {
      await ensureClassAccess(this.prisma, actor, classId);
    }

    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: { kind: true },
    });
    if (!exam) throw new NotFoundException('考卷不存在');

    const sessionWhere: Prisma.ExamSessionWhereInput = { examId, ...resultDateWhere(date), AND: [await teacherSessionWhere(this.prisma, actor, classId ? [classId] : undefined)] };
    if (classId != null && Number.isFinite(classId) && classId > 0) {
      sessionWhere.student = { classes: { some: { classId } } };
    }

    if (actor.role !== 'admin') {
      const memberships = await this.prisma.teacherClass.findMany({
        where: { teacherId: actor.id, ...(classId ? { classId } : {}) },
        select: { classId: true },
      });
      sessionWhere.student = { classes: { some: { classId: { in: memberships.map(row => row.classId) } } } };
    }

    const sessions = await this.prisma.examSession.findMany({
      where: await selectWritingRuns(this.prisma, sessionWhere, selection),
      include: {
        student: { select: { studentId: true, name: true } },
        answers: { orderBy: { questionId: 'asc' } },
        cheatLogs: { orderBy: { createdAt: 'asc' } },
        writingEvents: { orderBy: { createdAt: 'asc' } },
        writingSnapshots: { orderBy: { capturedAt: 'asc' } },
        aiUsageLogs: { orderBy: { createdAt: 'asc' } },
        exam: {
          include: {
            questions: { select: { id: true, orderNum: true } },
          },
        },
      },
      orderBy: [{ student: { studentId: 'asc' } }, { id: 'asc' }],
    });

    const header =
      'logKind,sessionId,studentId,studentName,questionId,orderNum,eventType,featureType,snapshotType,createdAt,durationMs,wordCount,payloadOrContent';
    const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [];
    for (const session of sessions) {
      const qOrder = new Map(session.exam.questions.map((q) => [q.id, q.orderNum] as const));
      for (const answer of session.answers) {
        lines.push(['answer', session.id, session.student.studentId, session.student.name,
          answer.questionId, qOrder.get(answer.questionId) ?? '', '', '', '',
          session.submittedAt?.toISOString() ?? '', '', answer.wordCount ?? '',
          JSON.stringify({ content: answer.content, aiScore: answer.aiScore,
            writingScore: answer.writingScore, cefrLevel: answer.cefrLevel,
            rubricSubscores: answer.rubricSubscores, aiFeedback: answer.aiFeedback }),
        ].map(escape).join(','));
      }
      for (const log of session.cheatLogs) {
        lines.push(['monitor', session.id, session.student.studentId, session.student.name,
          '', '', log.eventType, '', '', log.createdAt.toISOString(), '', '',
          JSON.stringify({ details: log.details, resolution: log.resolution }),
        ].map(escape).join(','));
      }
      for (const event of session.writingEvents) {
        const payload =
          event.payload && typeof event.payload === 'object'
            ? (event.payload as Record<string, unknown>)
            : {};
        lines.push(
          [
            'event',
            session.id,
            session.student.studentId,
            session.student.name,
            event.questionId ?? '',
            event.questionId ? qOrder.get(event.questionId) ?? '' : '',
            event.eventType,
            '',
            '',
            event.createdAt.toISOString(),
            payload.durationMs ?? '',
            payload.wordCount ?? '',
            JSON.stringify(event.payload ?? null),
          ]
            .map(escape)
            .join(','),
        );
      }
      for (const snap of session.writingSnapshots) {
        lines.push(
          [
            'snapshot',
            session.id,
            session.student.studentId,
            session.student.name,
            snap.questionId,
            qOrder.get(snap.questionId) ?? '',
            '',
            '',
            snap.snapshotType,
            snap.capturedAt.toISOString(),
            '',
            snap.wordCount ?? '',
            snap.content ?? '',
          ]
            .map(escape)
            .join(','),
        );
      }
      for (const usage of session.aiUsageLogs) {
        lines.push(
          [
            'ai_usage',
            session.id,
            session.student.studentId,
            session.student.name,
            usage.questionId ?? '',
            usage.questionId ? qOrder.get(usage.questionId) ?? '' : '',
            '',
            usage.featureType,
            '',
            usage.createdAt.toISOString(),
            '',
            '',
            JSON.stringify({
              inputContent: usage.inputContent,
              aiResponse: usage.aiResponse,
              adopted: usage.adopted,
              studentTextBefore: usage.studentTextBefore,
              studentTextAfter: usage.studentTextAfter,
              adoptedChanges: usage.adoptedChanges,
            }),
          ]
            .map(escape)
            .join(','),
        );
      }
    }

    return `${header}\n${lines.join('\n')}\n`;
  }
}
