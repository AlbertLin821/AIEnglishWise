import { STUDENT_PRIVATE_FIELDS } from '../auth/public-student';
import { PortfolioQuery, portfolioDates } from './portfolio-query';
import { teacherSessionWhere, ensureSessionAccess } from '../auth/session-access';
import { applyRunDefinition, applyAnswerDefinitions } from '../exams/run-definition';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ensureClassAccess,
  ensureExamAccess,
  ensureStudentAccess,
  type TeacherActor,
} from '../auth/access';
import { ScoringService } from '../scoring/scoring.service';

const SERVER_VERSION_LABELS: Record<string, string> = {
  'server:save': 'Server save', 'server:submit': 'Submission', 'server:ai_request': 'Draft sent for advice',
  'server:ai_feedback': 'Advice and original draft', 'server:adopt': 'Saved draft when advice was accepted',
  'server:score': 'Scoring result', 'server:score_unavailable': 'Scoring unavailable',
};

@Injectable()
export class StudentsService {
  constructor(
    private prisma: PrismaService,
    private scoringService: ScoringService,
  ) {}

  async portfolio(studentId: number, actor: TeacherActor, query: PortfolioQuery) {
    if (actor.role !== 'student') await ensureStudentAccess(this.prisma, actor, studentId);
    if (query.classId && actor.role !== 'student') await ensureClassAccess(this.prisma, actor, query.classId);
    const student = await this.prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { name: true, deletedAt: true } });
    const scope = actor.role === 'student' ? (query.classId ? { classId: query.classId } : {}) : await teacherSessionWhere(this.prisma, actor, query.classId ? [query.classId] : undefined);
    const sessions = await this.prisma.examSession.findMany({ where: { studentId, status: { in: ['submitted', 'graded'] }, startedAt: portfolioDates(query.from, query.to), ...(query.examId ? { examId: query.examId } : {}), ...(query.mode && query.mode !== 'all' ? { exam: { kind: query.mode } } : {}), AND: [scope] }, take: 201, orderBy: [{ startedAt: 'asc' }, { id: 'asc' }], include: {
      exam: true, answers: { include: { question: { select: { id: true, content: true, imageUrl: true, imageAlt: true, word1: true, word2: true, options: true, orderNum: true, type: true, maxPoints: true } } } }, writingSnapshots: { orderBy: { capturedAt: 'asc' } },
    } });
    if (sessions.length > 200) throw new BadRequestException('此範圍超過 200 場，請縮小日期或試卷範圍');
    const deletedClasses = new Set((await this.prisma.class.findMany({ where: { id: { in: sessions.flatMap(session => session.classId ? [session.classId] : []) }, deletedAt: { not: null } }, select: { id: true } })).map(row => row.id));
    for (const session of sessions) await applyRunDefinition(this.prisma, session);
    return { name: student.name, platform: 'Writing', generatedAt: new Date().toISOString(), items: sessions.map(session => ({
      id: String(session.id), assessmentId: String(session.examId), assessmentTitle: session.exam.title, title: `${session.exam.title} · Run ${session.attemptNo}`, mode: session.exam.kind, startedAt: session.startedAt?.toISOString() ?? null, submittedAt: session.submittedAt?.toISOString() ?? null, deleted: Boolean(student.deletedAt || session.exam.deletedAt || (session.classId && deletedClasses.has(session.classId))),
      sections: session.answers.sort((a, b) => a.question.orderNum - b.question.orderNum).map(answer => ({ title: `Q${answer.question.orderNum} · ${answer.question.type.replace(/_/g, ' ')}`, prompt: [answer.question.content, answer.question.word1, answer.question.word2, Array.isArray(answer.question.options) ? answer.question.options.map(option => typeof option === 'object' && option ? `${(option as { label?: string }).label ?? ''} ${(option as { text?: string }).text ?? ''}`.trim() : String(option)).join('\n') : '', answer.question.imageAlt].filter(Boolean).join('\n'), ...(answer.question.imageUrl ? { image: { url: answer.question.imageUrl, alt: answer.question.imageAlt ?? '' } } : {}), dimensions: Object.entries((answer.rubricSubscores ?? {}) as Record<string, unknown>).flatMap(([key, value]) => typeof value === 'number' && Number.isFinite(value) ? [{ label: key.replace(/([A-Z])/g, ' $1'), score: value, max: 5 }] : []), response: answer.content ?? '',
        score: answer.aiScore == null ? 'Not scored' : `${answer.aiScore} / 100${answer.writingScore == null ? '' : ` · Writing ${answer.writingScore} / 5`}${answer.rubricSubscores ? '\n' + Object.entries(answer.rubricSubscores as Record<string, unknown>).map(([key, value]) => `${key}: ${value} / 5`).join('\n') : ''}`,
        feedback: answer.aiFeedback ?? 'No feedback', versions: session.writingSnapshots.filter(row => row.questionId === answer.questionId).map(row => ({ at: row.capturedAt.toISOString(), source: row.serverRecorded ? SERVER_VERSION_LABELS[row.snapshotType] ?? 'Server save' : 'Browser-reported snapshot', text: row.content ?? '' })),
      })),
    })) };
  }

  private async getActorVisibleClassIds(actor: TeacherActor): Promise<number[] | null> {
    if (actor.role === 'admin') {
      return null;
    }
    const memberships = await this.prisma.teacherClass.findMany({
      where: { teacherId: actor.id },
      select: { classId: true },
    });
    return memberships.map((row) => row.classId);
  }

  async directory(actor: TeacherActor, query: string, page: number) {
    const admin = actor.role === 'admin';
    const active = {
      removedAt: null,
      class: {deletedAt: null, ...(admin ? {} : {teachers: {some: {teacherId: actor.id}}})},
    };
    const contains = {contains:query, mode:'insensitive' as const};
    const where = {
      deletedAt: null,
      ...(admin ? {} : {classes:{some:active}}),
      ...(query ? {OR:[{name:contains},{studentId:contains},{schoolName:contains}]} : {}),
    };
    const [items,total]=await Promise.all([
      this.prisma.student.findMany({
        where, orderBy:[{studentId:'asc'},{id:'asc'}],skip:(page-1)*20,take:20,
        select:{id:true,name:true,studentId:true,schoolName:true,
          classes:{where:active,select:{class:{select:{id:true,name:true}}},orderBy:{classId:'asc'}}},
      }),
      this.prisma.student.count({where}),
    ]);
    return {items,total};
  }

  /** 管理員：跨班學生列表（分頁） */
  async findAllPaginated(page?: number, limit?: number) {
    const p = page || 1;
    const l = limit || 20;
    const skip = (p - 1) * l;
    const where = { deletedAt: null };
    const orderBy: any = { studentId: 'asc' };
    const [items, total] = await Promise.all([
      this.prisma.student.findMany({ omit: STUDENT_PRIVATE_FIELDS,
        where,
        include: {
          classes: {
            include: {
              class: { select: { id: true, name: true } },
            },
            orderBy: { classId: 'asc' },
          },
        },
        orderBy,
        skip,
        take: l,
      }),
      this.prisma.student.count({ where }),
    ]);
    return {
      items,
      total,
      page: p,
      limit: l,
      totalPages: Math.ceil(total / l),
    };
  }

  async findByClass(classId: number, actor: TeacherActor, page?: number, limit?: number) {
    await ensureClassAccess(this.prisma, actor, classId);
    const where = { deletedAt: null, classes: { some: { classId, removedAt: null } } };
    /** 班級學生列表僅需分數權重與場次狀態，精簡 query 以降低大量學生時延遲 */
    const include = {
      sessions: {
        where: {
          AND: [await teacherSessionWhere(this.prisma, actor, [classId])],
          exam: {
            examClasses: {
              some: { classId },
            },
          },
        },
        orderBy: { id: 'desc' as const },
        include: {
          exam: {
            select: { title: true, startTime: true, endTime: true },
          },
          answers: {
            select: {
              aiScore: true,
              aiModel: true,
              question: { select: { maxPoints: true } },
            },
          },
        },
      },
      classes: {
        where: { removedAt: null, class: { deletedAt: null, ...(actor.role === 'admin' ? {} : { teachers: { some: { teacherId: actor.id } } }) } },
        include: {
          class: { select: { id: true, name: true } },
        },
        orderBy: { classId: 'asc' as const },
      },
    };
    const orderBy: any = { studentId: 'asc' };

    if (page === undefined && limit === undefined) {
      return this.prisma.student.findMany({ omit: STUDENT_PRIVATE_FIELDS, where, include, orderBy });
    }

    const p = page || 1;
    const l = limit || 20;
    const skip = (p - 1) * l;

    const [items, total] = await Promise.all([
      this.prisma.student.findMany({ omit: STUDENT_PRIVATE_FIELDS,
        where,
        include,
        orderBy,
        skip,
        take: l,
      }),
      this.prisma.student.count({ where }),
    ]);

    return { items, total, page: p, limit: l, totalPages: Math.ceil(total / l) };
  }

  async findById(id: number, actor: TeacherActor) {
    await ensureStudentAccess(this.prisma, actor, id);
    const visibleClassIds = await this.getActorVisibleClassIds(actor);
    const sessionScope = await teacherSessionWhere(this.prisma, actor);
    return this.prisma.student.findUnique({ omit: STUDENT_PRIVATE_FIELDS,
      where: { id },
      include: {
        classes: {
          where: visibleClassIds ? { classId: { in: visibleClassIds } } : undefined,
          include: {
            class: { select: { id: true, name: true } },
          },
          orderBy: { classId: 'asc' },
        },
        sessions: {
          where: visibleClassIds
            ? {
                AND: [sessionScope],
                exam: {
                  examClasses: {
                    some: {
                      classId: { in: visibleClassIds },
                    },
                  },
                },
              }
            : undefined,
          include: { exam: true, answers: { include: { question: true } } },
        },
      },
    });
  }

  async getStudentExams(studentId: number) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: {
        classes: { where: { removedAt: null, class: { deletedAt: null } }, select: { classId: true } },
      },
    });
    if (!student) return [];
    const classIds = student.classes.map((row) => row.classId);
    if (classIds.length === 0) return [];

    const now = new Date();
    const exams = await this.prisma.exam.findMany({
      where: {
        deletedAt: null,
        examClasses: { some: { classId: { in: classIds } } },
        status: 'published',
        OR: [
          { kind: 'practice' },
          { startTime: { lte: now }, endTime: { gte: now } },
        ],
      },
      include: {
        questions: { select: { id: true } },
        sessions: { where: { studentId: student.id }, orderBy: { attemptNo: 'desc' } },
      },
    });

    return exams.map((exam) => ({
      id: exam.id,
      title: exam.title,
      instructions: exam.instructions,
      difficulty: exam.difficulty,
      kind: exam.kind,
      timeLimit: exam.timeLimit,
      questionCount: exam.questions.length,
      startTime: exam.startTime,
      endTime: exam.endTime,
      sessionStatus: exam.sessions[0]?.status || 'not_started',
      usedRuns: exam.sessions.length,
      maxRuns: exam.maxRuns,
      canStartNewRun: exam.sessions.length < exam.maxRuns,
    }));
  }

  async getStudentExamPreview(studentId: number, examId: number) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: {
        classes: { where: { removedAt: null, class: { deletedAt: null } }, select: { classId: true } },
      },
    });
    if (!student) return null;

    const classIds = student.classes.map((row) => row.classId);
    if (classIds.length === 0) return null;

    const exam = await this.prisma.exam.findFirst({
      where: {
        id: examId,
        deletedAt: null,
        status: 'published',
        examClasses: { some: { classId: { in: classIds } } },
      },
      include: {
        examClasses: { where: { classId: { in: classIds } }, select: { classId: true, class: { select: { name: true } } } },
        questions: { select: { id: true, type: true } },
        sessions: {
          where: { studentId: student.id },
          orderBy: { id: 'desc' },
          take: 1,
        },
      },
    });
    if (!exam) {
      return null;
    }

    const now = new Date();
    const sessionStatus = exam.sessions[0]?.status || 'not_started';
    const isPractice = exam.kind === 'practice';
    const isCurrentlyAvailable = isPractice || (exam.startTime <= now && exam.endTime >= now);
    const hasOngoingSession = sessionStatus === 'in_progress' || sessionStatus === 'paused';

    if (!isCurrentlyAvailable && !hasOngoingSession) {
      return null;
    }

    const questionTypes = [...new Set(exam.questions.map((q) => q.type))];

    return {
      id: exam.id,
      title: exam.title,
      instructions: exam.instructions,
      typeInstructions: exam.typeInstructions,
      questionTypes,
      difficulty: exam.difficulty,
      kind: exam.kind,
      timeLimit: exam.timeLimit,
      questionCount: exam.questions.length,
      startTime: exam.startTime,
      endTime: exam.endTime,
      sessionStatus,
      sessionClassId: exam.sessions[0]?.classId ?? null,
      classes: exam.examClasses.map(row => ({ id: row.classId, name: row.class.name })),
    };
  }

  async getStudentExamResult(studentId: number, examId: number, requestedSessionId?: number) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: {
        classes: { select: { classId: true } },
      },
    });
    if (!student) return null;

    const classIds = student.classes.map((row) => row.classId);
    if (classIds.length === 0) return null;

    const exam = await this.prisma.exam.findFirst({
      where: {
        id: examId,
        deletedAt: null,
        examClasses: { some: { classId: { in: classIds } } },
      },
      include: {
        questions: {
          select: {
            id: true,
            orderNum: true,
            type: true,
            content: true,
            contentHtml: true,
            imageUrl: true,
            imageAlt: true,
            maxPoints: true,
          },
          orderBy: { orderNum: 'asc' },
        },
        sessions: {
          where: { studentId: student.id, ...(requestedSessionId ? { id: requestedSessionId } : {}) },
          orderBy: { id: 'desc' },
          take: 1,
          include: {
            answers: {
              include: {
                question: {
                  select: {
                    id: true,
                    orderNum: true,
                    type: true,
                    content: true,
                    contentHtml: true,
                    options: true,
                    imageUrl: true,
                    imageAlt: true,
                    maxPoints: true,
                  },
                },
              },
              orderBy: { question: { orderNum: 'asc' } },
            },
          },
        },
      },
    });
    if (!exam) return null;

    const session = exam.sessions[0] ?? null;
    if (session) {
      await applyRunDefinition(this.prisma, { id: session.id, exam, answers: session.answers });
      await applyAnswerDefinitions(this.prisma, session.answers);
    }
    if (requestedSessionId && !session) throw new NotFoundException('找不到此作答場次');
    const runs = await this.prisma.examSession.findMany({ where: { studentId, examId }, orderBy: { attemptNo: 'desc' }, select: { id: true, attemptNo: true, status: true, startedAt: true, submittedAt: true } });
    const queueState = session
      ? this.scoringService.getWritingQueueSessionState(session.id)
      : { state: 'idle' as const, position: null, total: 0 };
    const hasAiQueued = session?.answers.some((answer) => answer.aiModel === 'ai_queued') ?? false;
    const hasAiGrading = session?.answers.some((answer) => answer.aiModel === 'ai_grading') ?? false;
    const hasPendingReview = session?.answers.some((answer) => answer.aiModel === 'pending_review') ?? false;

    return {
      runs,
      exam: {
        id: exam.id,
        kind: exam.kind,
        title: exam.title,
        instructions: exam.instructions,
        timeLimit: exam.timeLimit,
        startTime: exam.startTime,
        endTime: exam.endTime,
        questionCount: exam.questions.length,
      },
      session: session
        ? {
            id: session.id,
            attemptNo: session.attemptNo,
            status: session.status,
            startedAt: session.startedAt,
            submittedAt: session.submittedAt,
            submissionReason: session.submissionReason,
            reviewRequestedAt: session.reviewRequestedAt,
            reviewResolvedAt: session.reviewResolvedAt,
            reviewStatus: session.reviewStatus,
            overallFeedbackEn: session.overallFeedbackEn,
            overallFeedbackZh: session.overallFeedbackZh,
            overallFeedbackVi: session.overallFeedbackVi,
            hasAiQueued,
            hasAiGrading,
            hasPendingReview,
            queueState,
            answers: session.answers,
          }
        : null,
    };
  }

  async getStudentExamHistory(studentId: number, examId: number, actor: TeacherActor, requestedSessionId?: number) {
    await ensureStudentAccess(this.prisma, actor, studentId);
    await ensureExamAccess(this.prisma, actor, examId);

    const session: any = await this.prisma.examSession.findFirst({
      where: { studentId, examId, ...(requestedSessionId ? { id: requestedSessionId } : {}) },
      orderBy: { attemptNo: 'desc' },
      include: {
        exam: {
          select: {
            id: true,
            title: true,
            timeLimit: true,
            startTime: true,
            endTime: true,
          },
        },
        answers: {
          include: {
            question: {
              select: {
                id: true,
                orderNum: true,
                type: true,
                content: true,
                contentHtml: true,
              },
            },
          },
          orderBy: { question: { orderNum: 'asc' } },
        },
        writingEvents: {
          orderBy: { createdAt: 'asc' },
        },
        writingSnapshots: {
          orderBy: { capturedAt: 'asc' },
          include: {
            question: {
              select: {
                id: true,
                orderNum: true,
                type: true,
              },
            },
          },
        },
        aiUsageLogs: {
          orderBy: { createdAt: 'asc' },
          include: {
            question: {
              select: {
                id: true,
                orderNum: true,
                type: true,
              },
            },
          },
        },
      },
    } as any);
    await applyRunDefinition(this.prisma, session);
    if (!session) return null;
    await ensureSessionAccess(this.prisma, actor, session.id);

    return {
      session: {
        id: session.id,
        status: session.status,
        startedAt: session.startedAt,
        submittedAt: session.submittedAt,
        answeredQuestionCount: session.answeredQuestionCount,
      },
      exam: session.exam,
      answers: session.answers,
      writingEvents: session.writingEvents,
      writingSnapshots: session.writingSnapshots,
      aiUsageLogs: session.aiUsageLogs,
    };
  }

  async requestExamReview(studentId: number, examId: number, requestedSessionId?: number) {
    const session = await this.prisma.examSession.findFirst({
      where: {
        studentId,
        examId,
        ...(requestedSessionId ? { id: requestedSessionId } : {}),
        exam: {
          deletedAt: null,
          examClasses: {
            some: {
              class: {
                students: { some: { studentId } },
              },
            },
          },
        },
      },
      select: { id: true, status: true },
      orderBy: { id: 'desc' },
    });
    await applyRunDefinition(this.prisma, session);
    if (!session) {
      throw new NotFoundException('找不到考試紀錄');
    }
    if (!['submitted', 'graded'].includes(session.status)) {
      throw new BadRequestException('考試尚未交卷，無法回報批改疑慮');
    }
    return this.prisma.examSession.update({
      where: { id: session.id },
      data: {
        reviewRequestedAt: new Date(),
        reviewResolvedAt: null,
        reviewStatus: 'open',
      },
      select: {
        id: true,
        reviewRequestedAt: true,
        reviewStatus: true,
      },
    });
  }

  async resolveExamReview(studentId: number, examId: number, actor: TeacherActor, requestedSessionId?: number) {
    await ensureStudentAccess(this.prisma, actor, studentId);
    const session = await this.prisma.examSession.findFirst({
      where: {
        studentId,
        examId,
        ...(requestedSessionId ? { id: requestedSessionId } : {}),
        exam: { deletedAt: null },
      },
      select: { id: true, examId: true, status: true, reviewStatus: true },
      orderBy: { id: 'desc' },
    });
    await applyRunDefinition(this.prisma, session);
    if (session) await ensureSessionAccess(this.prisma, actor, session.id);
    if (!session) {
      throw new NotFoundException('找不到考試紀錄');
    }
    await ensureExamAccess(this.prisma, actor, session.examId);
    if (!['submitted', 'graded'].includes(session.status)) {
      throw new BadRequestException('考試尚未交卷，無法處理批改疑慮');
    }
    if (session.reviewStatus !== 'open' && session.reviewStatus !== 'regrading') {
      return {
        id: session.id,
        reviewResolvedAt: null,
        reviewStatus: session.reviewStatus,
      };
    }
    return this.prisma.examSession.update({
      where: { id: session.id },
      data: {
        reviewResolvedAt: new Date(),
        reviewStatus: 'resolved',
      },
      select: {
        id: true,
        reviewResolvedAt: true,
        reviewStatus: true,
      },
    });
  }
}
