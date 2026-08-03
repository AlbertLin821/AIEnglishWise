import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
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

  async aiRevision(
    sessionId: number,
    studentId: number,
    questionId: number,
    content: string,
  ) {
    const session = await this.assertPracticeSession(sessionId, studentId);
    const question = await this.prisma.question.findFirst({
      where: { id: questionId, examId: session.examId },
    });
    if (!question) throw new BadRequestException('題目不屬於此練習卷');

    const answer = await this.upsertAnswer(sessionId, questionId, content);
    const { feedback, model } = await this.scoringService.runPracticeRevision({
      questionType: question.type,
      promptText: question.content,
      studentAnswer: content,
      word1: question.word1,
      word2: question.word2,
    });

    const feedbackTypes = classifyAiFeedbackTypes(feedback);
    const usage = await this.prisma.aiUsageLog.create({
      data: {
        sessionId,
        questionId,
        featureType: AI_USAGE_FEATURES.AI_REVISION,
        inputContent: content,
        aiResponse: feedback,
        studentTextBefore: content,
        adoptedChanges: { aiFeedbackTypes: feedbackTypes } as Prisma.InputJsonValue,
      },
    });

    return {
      aiUsageLogId: usage.id,
      feedback,
      aiFeedbackTypes: feedbackTypes,
      model,
      answerId: answer.id,
    };
  }

  async aiScore(sessionId: number, studentId: number, questionId: number, content: string) {
    const session = await this.assertPracticeSession(sessionId, studentId);
    const question = await this.prisma.question.findFirst({
      where: { id: questionId, examId: session.examId },
    });
    if (!question) throw new BadRequestException('題目不屬於此練習卷');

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

    const graded = await this.scoringService.runPracticeScoreForAnswer(sessionId, answer.id);

    const usage = await this.prisma.aiUsageLog.create({
      data: {
        sessionId,
        questionId,
        featureType: AI_USAGE_FEATURES.AI_SCORE,
        inputContent: content,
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
  }

  async adoptSuggestion(sessionId: number, studentId: number, usageLogId: number) {
    await this.assertPracticeSession(sessionId, studentId);

    const usage = await this.prisma.aiUsageLog.findUnique({
      where: { id: usageLogId },
    });
    if (!usage || usage.sessionId !== sessionId) {
      throw new NotFoundException('找不到此 AI 建議紀錄');
    }
    if (usage.featureType !== AI_USAGE_FEATURES.AI_REVISION) {
      throw new BadRequestException('僅 AI 建議可標記為已接受');
    }

    const answer = usage.questionId
      ? await this.prisma.answer.findUnique({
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

    await this.prisma.aiUsageLog.update({
      where: { id: usageLogId },
      data: {
        adopted: true,
        adoptedAt: new Date(),
        studentTextAfter: afterText,
        adoptedChanges: { ...existing, ...diff, uptake: true } as Prisma.InputJsonValue,
      },
    });

    return { adopted: true, draftDiff: diff };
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
      where: { studentId, examId },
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
    if (!session) return [];
    return this.buildSessionMetricsRows(session);
  }

  async exportWritingMetricsCsv(studentId: number, examId: number, actor: TeacherActor) {
    const rows = await this.getWritingMetrics(studentId, examId, actor);
    const session = await this.prisma.examSession.findFirst({
      where: { studentId, examId },
      include: { student: { select: { studentId: true, name: true } } },
    });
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
  ) {
    await ensureExamAccess(this.prisma, actor, examId);
    if (classId != null && Number.isFinite(classId) && classId > 0) {
      await ensureClassAccess(this.prisma, actor, classId);
    }

    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: { kind: true },
    });
    if (!exam || exam.kind !== 'practice') {
      throw new BadRequestException('研究指標匯出僅適用於練習卷');
    }

    const sessionWhere: {
      examId: number;
      student?: { classes: { some: { classId: number } } };
    } = { examId };
    if (classId != null && Number.isFinite(classId) && classId > 0) {
      sessionWhere.student = { classes: { some: { classId } } };
    }

    const sessions = await this.prisma.examSession.findMany({
      where: sessionWhere,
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
  ) {
    await ensureExamAccess(this.prisma, actor, examId);
    if (classId != null && Number.isFinite(classId) && classId > 0) {
      await ensureClassAccess(this.prisma, actor, classId);
    }

    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: { kind: true },
    });
    if (!exam || exam.kind !== 'practice') {
      throw new BadRequestException('研究原始 log 匯出僅適用於練習卷');
    }

    const sessionWhere: {
      examId: number;
      student?: { classes: { some: { classId: number } } };
    } = { examId };
    if (classId != null && Number.isFinite(classId) && classId > 0) {
      sessionWhere.student = { classes: { some: { classId } } };
    }

    const sessions = await this.prisma.examSession.findMany({
      where: sessionWhere,
      include: {
        student: { select: { studentId: true, name: true } },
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
