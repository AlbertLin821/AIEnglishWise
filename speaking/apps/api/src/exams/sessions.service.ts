import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { phaseAt, taskUnits, type AssessmentTask, type AssessmentUnit } from '@speakingwise/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { studentTask, studentUnit } from './student-task.js';
import { publicScore } from '../common/public-score.js';
import { assertClassOpen } from '../identity/class-platform.js';

export interface ItemState {
  task?: { title: string; prompt: string; taskType: string; content: unknown; teacherReference?: unknown; aiSettings?: unknown; learningMaterial?: unknown };
  units: AssessmentUnit[];
  unitIndex: number;
  startedAt: number | null;
  done: boolean;
  skipped: number[];
}

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async available(userId: string) {
    const publications = await this.prisma.examPublication.findMany({ where: { active: true, exam: { archivedAt: null }, classroom: { deletedAt: null, members: { some: { userId, removedAt: null, user: { deletedAt: null } } } } }, include: { exam: { include: { sections: { include: { _count: { select: { tasks: true } } } } } }, classroom: { select: { name: true } } }, orderBy: { createdAt: 'desc' } });
    const sessions = await this.prisma.examSession.findMany({ where: { userId, mode: 'EXAM' }, select: { examId: true, classId: true, status: true, endsAt: true } });
    return publications.map(publication => {
      const runs = sessions.filter(session => session.examId === publication.examId && session.classId === publication.classId);
      return { id: publication.id, examId: publication.examId, classId: publication.classId, className: publication.classroom.name, name: publication.exam.name, type: publication.exam.type, maxRuns: publication.maxRuns, usedRuns: runs.length, canStart: runs.length < publication.maxRuns || runs.some(run => run.status === 'IN_PROGRESS' && run.endsAt && run.endsAt > new Date()), sections: publication.exam.sections.map(section => ({ taskCount: section._count.tasks })) };
    });
  }

  async create(userId: string, examId: string, classId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
      if (actor?.role !== 'STUDENT') throw new ForbiddenException('Student access required');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
      const publications = await tx.examPublication.findMany({ where: { examId, ...(classId ? { classId } : {}), active: true, exam: { archivedAt: null }, classroom: { deletedAt: null, members: { some: { userId, removedAt: null, user: { deletedAt: null } } } } } });
      if (publications.length !== 1) throw new ForbiddenException('Select an assigned class assessment');
      const publication = publications[0]!;
      await assertClassOpen(tx, publication.classId);
      const student = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { locale: true } });
      const active = await tx.examSession.findFirst({ where: { userId, examId, classId: publication.classId, mode: 'EXAM', status: 'IN_PROGRESS', endsAt: { gt: new Date() } } });
      if (active) return { id: active.id };
      const used = await tx.examSession.count({ where: { userId, examId, classId: publication.classId, mode: 'EXAM' } });
      if (used >= publication.maxRuns) throw new ForbiddenException('Assessment run limit reached');
      const exam = await tx.exam.findUnique({ where: { id: examId }, include: { tasks: { include: {learningMaterial:true}, orderBy: [{ section: { order: 'asc' } }, { order: 'asc' }] } } });
      if (!exam) throw new NotFoundException('Exam not found');
      const publishedTasks = (publication.snapshot as unknown as { tasks?: Array<AssessmentTask & { teacherReference?: unknown }> } | null)?.tasks ?? exam.tasks;
      const items = publishedTasks.map(task => ({ task, units: taskUnits(task).filter(unit => task.taskType !== 'LISTEN_AND_REPEAT' || (task.content as { audio?: Array<{ index: number; url: string }> }).audio?.some(audio => audio.index === unit.index && audio.url)) })).filter(item => item.units.length);
      if (!items.length) throw new BadRequestException('This exam has no available questions');
      const now = Date.now();
      const seconds = items.flatMap((item) => item.units).reduce((sum, unit) => sum + unit.readSec + unit.listenSec + unit.prepareSec + (unit.studentBudgetSec ? 3600 : unit.answerSec) + unit.bufferSec, 0);
      const session = await tx.examSession.create({ data: {
        userId, examId, classId: publication.classId, publicationSnapshot: { publicationId: publication.id, maxRuns: publication.maxRuns, feedbackLocale: publication.feedbackLocale ?? student.locale, feedbackLocaleSource: publication.feedbackLocale ? 'teacher' : 'student', runNumber: used + 1 }, mode: 'EXAM', status: 'IN_PROGRESS', startedAt: new Date(now), endsAt: new Date(now + (seconds + 600) * 1000),
        items: { create: items.map(({ task, units }, order) => ({ taskId: task.id, order, state: { task: { title: task.title, prompt: task.prompt, taskType: task.taskType, content: task.content, teacherReference: task.teacherReference ?? null, aiSettings: task.aiSettings ?? {}, ...(task.learningMaterial !== undefined ? { learningMaterial: task.learningMaterial } : {}) }, units, unitIndex: 0, startedAt: order === 0 ? now : null, done: false, skipped: [] } as unknown as Prisma.InputJsonValue })) },
      } });
      return { id: session.id };
    });
  }

  async list(userId: string) {
    const sessions = await this.prisma.examSession.findMany({ where: { userId, mode: 'EXAM' }, orderBy: { createdAt: 'desc' }, take: 20 });
    const exams = await this.prisma.exam.findMany({ where: { id: { in: sessions.map((item) => item.examId) } }, select: { id: true, name: true } });
    return sessions.map((item) => ({ ...item, name: exams.find((exam) => exam.id === item.examId)?.name ?? '', status: item.status === 'IN_PROGRESS' && item.endsAt && item.endsAt < new Date() ? 'EXPIRED' : item.status }));
  }

  async get(userId: string, id: string) {
    const session = await this.prisma.examSession.findFirst({ where: { id, userId, mode: 'EXAM' }, include: { items: { orderBy: { order: 'asc' }, include: { task: true } } } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.status === 'IN_PROGRESS' && session.endsAt && session.endsAt < new Date()) {
      await this.prisma.examSession.update({ where: { id }, data: { status: 'EXPIRED' } });
      session.status = 'EXPIRED';
    }
    const attempts = await this.prisma.attempt.findMany({ where: { userId, sessionId: id }, select: { id: true, taskId: true, questionIndex: true, status: true, recordingRun: { select: { reason: true } }, recordings: { select: { id: true }, take: 1 }, score: { select: { overall: true, details: true } } } });
    const current = session.items.find((item) => !(item.state as unknown as ItemState).done);
    const state = current?.state as unknown as ItemState | undefined;
    const unit = state?.units[state.unitIndex];
    return { ...session, items: session.items.map(item => {
      const saved = item.state as unknown as ItemState;
      const task = studentTask(saved.task ?? item.task);
      return { ...item, task, state: { ...saved, task, units: saved.units.map(value => studentUnit(task.taskType, value)) } };
    }), attempts: attempts.map(attempt => ({ ...attempt, score: publicScore(attempt.score) })), currentItemId: current?.id ?? null, unit: unit ? studentUnit(state?.task?.taskType ?? current!.task.taskType, unit) : null, clock: unit && state?.startedAt ? phaseAt(unit, state.startedAt, Date.now()) : null, serverNow: Date.now() };
  }

  async advance(userId: string, id: string, itemId: string, questionIndex: number, skip: boolean) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id = ${id}::uuid FOR UPDATE`;
      const session = await tx.examSession.findFirst({ where: { id, userId, mode: 'EXAM' }, include: { items: { orderBy: { order: 'asc' } } } });
      if (!session) throw new NotFoundException('Session not found');
      if (session.status !== 'IN_PROGRESS' || !session.endsAt || session.endsAt.getTime() < Date.now()) throw new BadRequestException('Session has ended');
      const current = session.items.find((item) => !(item.state as unknown as ItemState).done);
      if (!current || current.id !== itemId) throw new BadRequestException('Question is locked');
      const state = current.state as unknown as ItemState;
      const unit = state.units[state.unitIndex]!;
      if (unit.index !== questionIndex) throw new BadRequestException('Question has changed');
      const attempt = await tx.attempt.findFirst({ where: { sessionId: id, userId, taskId: current.taskId, questionIndex, recordings: { some: { objectKey: { not: 'pending' } } } } });
      if (!skip && !attempt) throw new BadRequestException('Upload your recording first');
      if (skip) state.skipped.push(questionIndex);
      state.unitIndex += 1;
      state.done = state.unitIndex >= state.units.length;
      state.startedAt = Date.now();
      await tx.examSessionItem.update({ where: { id: current.id }, data: { state: state as unknown as Prisma.InputJsonValue } });
      if (state.done) {
        const next = session.items.find((item) => item.order > current.order);
        if (next) {
          const nextState = next.state as unknown as ItemState;
          nextState.startedAt = Date.now();
          await tx.examSessionItem.update({ where: { id: next.id }, data: { state: nextState as unknown as Prisma.InputJsonValue } });
        }
      }
    });
    return this.get(userId, id);
  }

  async submit(userId: string, id: string) {
    const session = await this.get(userId, id);
    if (!['IN_PROGRESS', 'SUBMITTED'].includes(session.status) || session.currentItemId) throw new BadRequestException('Complete or skip every question before submitting');
    await this.prisma.$transaction(async tx => {
      if (session.status !== 'SUBMITTED') await tx.examSession.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: new Date() } });
      const recordings = await tx.recording.findMany({ where: { scoreRequestedAt: null, attempt: { sessionId: id, userId }, OR: [{ error: null }, { error: { notIn: ['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'] } }] }, select: { id: true } });
      for (const recording of recordings) await tx.recording.updateMany({ where: { id: recording.id, scoreRequestedAt: null }, data: { scoreRequestedAt: new Date(), scoreRequestId: recording.id, scoreQueuePending: true } });
    });
    return this.get(userId, id);
  }
}
