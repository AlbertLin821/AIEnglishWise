import { Injectable, Logger } from '@nestjs/common';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ensureExamAccess,
  ensureStudentAccess,
  isAdminRole,
  isViewerRole,
  type TeacherActor,
} from '../auth/access';

const CHEAT_LOCK_THRESHOLD = 3;
const CHEAT_WARNING_LIMIT = CHEAT_LOCK_THRESHOLD - 1;
const OBSERVATION_ONLY_EVENTS = new Set(['window_blur', 'tab_switch', 'exit_fullscreen']);
const LOCK_ELIGIBLE_EVENTS = new Set(['chinese_input', 'grammar_extension', 'browser_back']);

type CheatEventResult = {
  action: 'warn' | 'paused';
  log: any;
  created: boolean;
  warningNumber?: number;
  remainingWarnings?: number;
  lockThreshold: number;
  observationOnly?: boolean;
};

@Injectable()
export class CheatService {
  private readonly logger = new Logger(CheatService.name);

  constructor(private prisma: PrismaService) {}

  private getEventId(details: unknown): string | null {
    if (!details || typeof details !== 'object') return null;
    const value = (details as Record<string, unknown>).eventId;
    const eventId = String(value ?? '').trim();
    return eventId.length > 0 ? eventId : null;
  }

  private getDetailsAction(details: unknown): string {
    if (!details || typeof details !== 'object') return '';
    return String((details as Record<string, unknown>).action ?? '').trim();
  }

  private getWarningMetadata(warningNumber: number, observationOnly = false) {
    const safeWarningNumber = Math.max(1, Math.min(CHEAT_LOCK_THRESHOLD, warningNumber));
    return {
      warningNumber: safeWarningNumber,
      remainingWarnings: Math.max(0, CHEAT_WARNING_LIMIT - safeWarningNumber),
      lockThreshold: CHEAT_LOCK_THRESHOLD,
      observationOnly,
    };
  }

  private isObservationOnlyEvent(eventType: string): boolean {
    return OBSERVATION_ONLY_EVENTS.has(eventType);
  }

  private isLockEligibleEvent(eventType: string): boolean {
    return LOCK_ELIGIBLE_EVENTS.has(eventType);
  }

  private async countWarnings(sessionId: number, eventType?: string): Promise<number> {
    return this.prisma.cheatLog.count({
      where: {
        sessionId,
        resolution: 'warning',
        ...(eventType ? { eventType } : {}),
      },
    });
  }

  async logCheatEvent(sessionId: number, eventType: string, details?: any): Promise<CheatEventResult> {
    this.logger.warn(`Cheat event: session=${sessionId}, type=${eventType}`);
    const eventId = this.getEventId(details);

    if (eventId) {
      const logs = await this.prisma.cheatLog.findMany({
        where: { sessionId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      });
      const duplicate = logs.find((log) => {
        const stored = this.getEventId(log.details);
        return stored === eventId;
      });
      if (duplicate) {
        const warningCount = await this.countWarnings(
          sessionId,
          this.isLockEligibleEvent(eventType) ? eventType : undefined,
        );
        const warningNumber =
          duplicate.resolution === 'warning'
            ? Math.max(1, warningCount)
            : CHEAT_LOCK_THRESHOLD;
        const observationOnly = this.isObservationOnlyEvent(eventType) || !this.isLockEligibleEvent(eventType);
        return {
          action: duplicate.resolution === 'warning' ? 'warn' : 'paused',
          log: duplicate,
          created: false,
          ...this.getWarningMetadata(warningNumber, observationOnly),
        };
      }
    }

    const existing = await this.prisma.cheatLog.findFirst({
      where: {
        sessionId,
        resolution: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      const isLegacyChineseWarning =
        existing.eventType === 'chinese_input' &&
        this.getDetailsAction(existing.details) !== 'repeat_attempt';
      if (isLegacyChineseWarning) {
        await this.prisma.cheatLog.update({
          where: { id: existing.id },
          data: { resolution: 'warning' },
        });
      } else {
        await this.prisma.examSession.update({
          where: { id: sessionId },
          data: { status: 'paused' },
        });
        return {
          action: 'paused',
          log: existing,
          created: false,
          ...this.getWarningMetadata(CHEAT_LOCK_THRESHOLD),
        };
      }
    }

    const isObservationOnly = this.isObservationOnlyEvent(eventType);
    const isLockEligible = this.isLockEligibleEvent(eventType);
    const observationOnly = isObservationOnly || !isLockEligible;
    const warningCount = await this.countWarnings(sessionId, isLockEligible ? eventType : undefined);
    const nextWarningNumber = warningCount + 1;
    const shouldPause = !isObservationOnly && isLockEligible && warningCount >= CHEAT_WARNING_LIMIT;

    const log = await this.prisma.cheatLog.create({
      data: {
        sessionId,
        eventType,
        details,
        resolution: shouldPause ? null : 'warning',
      },
    });

    if (!shouldPause) {
      return {
        action: 'warn',
        log,
        created: true,
        ...this.getWarningMetadata(nextWarningNumber, observationOnly),
      };
    }

    await this.prisma.examSession.update({
      where: { id: sessionId },
      data: { status: 'paused' },
    });
    return {
      action: 'paused',
      log,
      created: true,
      ...this.getWarningMetadata(CHEAT_LOCK_THRESHOLD),
    };
  }

  async logCheatEventForStudent(
    sessionId: number,
    studentId: number,
    eventType: string,
    details?: any,
  ): Promise<CheatEventResult> {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      select: { id: true, studentId: true },
    });
    if (!session) {
      throw new NotFoundException('考試工作階段不存在');
    }
    if (session.studentId !== studentId) {
      throw new ForbiddenException('無權回報此考試工作階段');
    }
    return this.logCheatEvent(sessionId, eventType, details);
  }

  async unlockSession(logId: number, teacherId: number, actor: TeacherActor) {
    const logBeforeUpdate = await this.prisma.cheatLog.findUnique({
      where: { id: logId },
      select: {
        id: true,
        session: {
          select: {
            examId: true,
            student: { select: { id: true } },
          },
        },
      },
    });
    if (logBeforeUpdate) {
      await ensureExamAccess(this.prisma, actor, logBeforeUpdate.session.examId);
      await ensureStudentAccess(this.prisma, actor, logBeforeUpdate.session.student.id);
    }
    // Update the cheat log
    await this.prisma.cheatLog.update({
      where: { id: logId },
      data: { resolvedBy: teacherId, resolution: 'unlocked' },
    });

    // Get session from log
    const log = await this.prisma.cheatLog.findUnique({
      where: { id: logId },
      select: { sessionId: true },
    });

    if (log) {
      await this.prisma.examSession.update({
        where: { id: log.sessionId },
        data: { status: 'in_progress' },
      });
    }

    return { status: 'unlocked', sessionId: log?.sessionId };
  }

  async terminateSession(logId: number, teacherId: number, actor: TeacherActor) {
    const logBeforeUpdate = await this.prisma.cheatLog.findUnique({
      where: { id: logId },
      select: {
        id: true,
        session: {
          select: {
            examId: true,
            student: { select: { id: true } },
          },
        },
      },
    });
    if (logBeforeUpdate) {
      await ensureExamAccess(this.prisma, actor, logBeforeUpdate.session.examId);
      await ensureStudentAccess(this.prisma, actor, logBeforeUpdate.session.student.id);
    }
    // Update the cheat log
    await this.prisma.cheatLog.update({
      where: { id: logId },
      data: { resolvedBy: teacherId, resolution: 'terminated' },
    });

    // Get session from log
    const log = await this.prisma.cheatLog.findUnique({
      where: { id: logId },
      select: { sessionId: true },
    });

    if (log) {
      await this.forceZeroViolationSession(log.sessionId);
    }

    return { status: 'terminated', sessionId: log?.sessionId };
  }

  private async forceZeroViolationSession(sessionId: number) {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: {
        exam: {
          include: {
            questions: {
              select: { id: true, type: true },
              orderBy: { orderNum: 'asc' },
            },
          },
        },
      },
    });
    if (!session) return;

    const submittedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const question of session.exam.questions) {
        await tx.answer.upsert({
          where: { sessionId_questionId: { sessionId, questionId: question.id } },
          update: {
            aiScore: 0,
            aiFeedback: '違規強制結束，成績以 0 分計算。',
            aiModel: 'system',
            writingScore: ['general_paragraph_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'].includes(question.type) ? 0 : null,
            cefrLevel: null,
          },
          create: {
            sessionId,
            questionId: question.id,
            content: '',
            aiScore: 0,
            aiFeedback: '違規強制結束，成績以 0 分計算。',
            aiModel: 'system',
            writingDurationSeconds: 0,
            wordCount: 0,
            writingScore: ['general_paragraph_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'].includes(question.type) ? 0 : null,
            cefrLevel: null,
          },
        });
      }
      await tx.examSession.update({
        where: { id: sessionId },
        data: {
          status: 'graded',
          resultFlag: 'violation',
          submittedAt,
          overallFeedbackZh: '違規強制結束，總分以 0 分計算。',
          overallFeedbackEn: 'Terminated for a rule violation. The final score is 0.',
        },
      });
    });
  }

  async getPendingAlerts(actor: TeacherActor, page?: number, limit?: number, includeResolved = false) {
    const where = {
      ...(includeResolved ? {} : { resolution: null }),
      ...(!isAdminRole(actor.role) && !isViewerRole(actor.role)
        ? {
            session: {
              student: {
                classes: {
                  some: {
                    class: {
                      teachers: {
                        some: { teacherId: actor.id },
                      },
                    },
                  },
                },
              },
              exam: {
                examClasses: {
                  some: {
                    class: {
                      teachers: {
                        some: { teacherId: actor.id },
                      },
                    },
                  },
                },
              },
            },
          }
        : {}),
    };
    const include = {
      resolver: { select: { name: true, email: true } },
      session: {
        include: {
          student: { select: { studentId: true, name: true } },
          exam: { select: { title: true } },
        },
      },
    };
    const orderBy: any = { createdAt: 'desc' };

    if (page === undefined && limit === undefined) {
      return this.prisma.cheatLog.findMany({ where, include, orderBy });
    }

    const p = page || 1;
    const l = limit || 20;
    const skip = (p - 1) * l;

    const [items, total] = await Promise.all([
      this.prisma.cheatLog.findMany({
        where,
        include,
        orderBy,
        skip,
        take: l,
      }),
      this.prisma.cheatLog.count({ where }),
    ]);

    return { items, total, page: p, limit: l, totalPages: Math.ceil(total / l) };
  }

  async getLogsBySession(sessionId: number, actor: TeacherActor) {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      select: { examId: true, student: { select: { id: true } } },
    });
    if (session) {
      await ensureExamAccess(this.prisma, actor, session.examId);
      await ensureStudentAccess(this.prisma, actor, session.student.id);
    }
    return this.prisma.cheatLog.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getSessionIdByLogId(logId: number): Promise<number | null> {
    const log = await this.prisma.cheatLog.findUnique({
      where: { id: logId },
      select: { sessionId: true },
    });
    return log?.sessionId ?? null;
  }
}
