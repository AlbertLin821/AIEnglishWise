import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';
import { isAdminRole, isViewerRole, type TeacherActor } from './auth/access';
import { computeTimeRemainingSeconds } from './exams/exam-time.util';

@Injectable()
export class AppService {
  constructor(private prisma: PrismaService) {}

  getHello(): string {
    return 'NCYU Online English Exam API';
  }

  async getActiveAnnouncements() {
    return this.prisma.announcement.findMany({
      where: { isActive: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
      select: {
        id: true,
        title: true,
        content: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getAnnouncements() {
    return this.prisma.announcement.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        creator: { select: { id: true, name: true, email: true } },
      },
    });
  }

  async createAnnouncement(
    input: { title?: string; content?: string; isActive?: boolean },
    actor: TeacherActor,
  ) {
    const title = String(input?.title ?? '').trim();
    const content = String(input?.content ?? '').trim();
    if (!title || !content) {
      throw new BadRequestException('公告標題與內容不可為空');
    }
    return this.prisma.announcement.create({
      data: {
        title,
        content,
        isActive: input?.isActive !== false,
        createdBy: actor.id,
      },
    });
  }

  async updateAnnouncement(
    id: number,
    input: { title?: string; content?: string; isActive?: boolean },
  ) {
    const existing = await this.prisma.announcement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('公告不存在');
    const data: { title?: string; content?: string; isActive?: boolean } = {};
    if (input.title !== undefined) {
      data.title = String(input.title).trim();
      if (!data.title) throw new BadRequestException('公告標題不可為空');
    }
    if (input.content !== undefined) {
      data.content = String(input.content).trim();
      if (!data.content) throw new BadRequestException('公告內容不可為空');
    }
    if (input.isActive !== undefined) data.isActive = Boolean(input.isActive);
    return this.prisma.announcement.update({ where: { id }, data });
  }

  async deleteAnnouncement(id: number) {
    return this.prisma.announcement.delete({ where: { id } });
  }

  private getTaipeiStartOfTodayUtc(now = new Date()): Date {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    return new Date(Date.UTC(value('year'), value('month') - 1, value('day')) - 8 * 60 * 60 * 1000);
  }

  async getDashboardStats(actor: TeacherActor) {
    const now = new Date();
    const teacherExamScope =
      !isAdminRole(actor.role) && !isViewerRole(actor.role)
        ? {
            examClasses: {
              some: {
                class: {
                  teachers: {
                    some: { teacherId: actor.id },
                  },
                },
              },
            },
          }
        : undefined;
    
    // Active participants: a session is active only while its own time limit is still valid.
    const activeSessionCandidates = await this.prisma.examSession.findMany({
      where: {
        status: 'in_progress',
        exam: {
          deletedAt: null,
          status: 'published',
          startTime: { lte: now },
          endTime: { gte: now },
          ...(teacherExamScope ?? {}),
        },
      },
      select: {
        startedAt: true,
        exam: { select: { timeLimit: true, endTime: true } },
      },
    });
    const activeSessions = activeSessionCandidates.filter(
      (session) =>
        computeTimeRemainingSeconds(
          session.startedAt,
          session.exam.timeLimit,
          now,
          session.exam.endTime,
        ) > 0,
    ).length;

    // Pending cheat alerts
    const pendingAlerts = await this.prisma.cheatLog.count({
      where: {
        resolution: null,
        ...(!isAdminRole(actor.role) && !isViewerRole(actor.role)
          ? {
              session: {
                exam: teacherExamScope,
              },
            }
          : {}),
      },
    });

    // Submitted sessions since today's 00:00 in Asia/Taipei (UTC+8).
    const todayStartTaipeiUtc = this.getTaipeiStartOfTodayUtc(now);
    const totalSubmissions = await this.prisma.examSession.count({
      where: {
        status: { in: ['submitted', 'graded'] },
        submittedAt: { gte: todayStartTaipeiUtc },
        ...(!isAdminRole(actor.role) && !isViewerRole(actor.role)
          ? {
              exam: teacherExamScope,
            }
          : {}),
      },
    });

    const sessionsAwaitingScore = await this.prisma.examSession.count({
      where: {
        status: 'submitted',
        ...(!isAdminRole(actor.role) && !isViewerRole(actor.role)
          ? {
              exam: teacherExamScope,
            }
          : {}),
      },
    });

    const sessionsPendingReview = await this.prisma.examSession.count({
      where: {
        ...(!isAdminRole(actor.role) && !isViewerRole(actor.role)
          ? {
              exam: teacherExamScope,
            }
          : {}),
        answers: { some: { aiModel: 'pending_review' } },
      },
    });

    const reviewLogs = await this.prisma.examSession.findMany({
      where: {
        reviewRequestedAt: { not: null },
        reviewStatus: { in: ['open', 'regrading'] },
        ...(!isAdminRole(actor.role) && !isViewerRole(actor.role)
          ? {
              exam: teacherExamScope,
            }
          : {}),
      },
      orderBy: { reviewRequestedAt: 'desc' },
      take: 10,
      select: {
        id: true,
        reviewRequestedAt: true,
        reviewStatus: true,
        student: { select: { id: true, studentId: true, name: true } },
        exam: { select: { id: true, title: true } },
      },
    });

    const recentLogs =
      reviewLogs.length > 0
        ? reviewLogs.map((row) => ({
            id: row.id,
            type: 'review_request',
            message: `${row.student.name}（${row.student.studentId}）回報批改有疑慮：${row.exam.title}`,
            time: row.reviewRequestedAt,
            status: row.reviewStatus,
            sessionId: row.id,
            studentId: row.student.id,
            examId: row.exam.id,
          }))
        : [{ id: 1, type: 'info', message: '系統運行正常', time: new Date() }];

    return {
      activeSessions,
      pendingAlerts,
      totalSubmissions,
      sessionsAwaitingScore,
      sessionsPendingReview,
      recentLogs,
    };
  }
}
