import { assignedClass } from '../users/class-access.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type RecordingRun } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { phaseAt, taskUnits } from '@speakingwise/shared';
import type { ItemState } from '../exams/sessions.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { previousTurn, speakWiseKind } from '../queue/speakwise.js';
import { requireStudentBank, requirePracticeWindow } from '../exams/bank-access.js';
import { assertClassOpen } from '../identity/class-platform.js';

type Tx = Prisma.TransactionClient;
type Role = 'STUDENT' | 'EXAMINER' | 'WAITING';
type Event = { id: string; kind: string; at: string; [key: string]: unknown };
export interface ReserveInput { id: string; taskId: string; questionIndex: number; mode: 'EXAM' | 'PRACTICE'; sessionId?: string; practiceActivityId?: string; notes?: string }
export interface RunEventInput { id: string; kind: 'START' | 'STOP' | 'DEVICE' | 'CANCEL' | 'ROLE' | 'SUSPEND' | 'RESUME'; role?: Role; durationMs?: number; signalPeak?: number; evidence?: 'track-ended' | 'recorder-error' | 'permission-revoked' | 'unknown'; version?: number }

export function projectClock(run: Pick<RecordingRun, 'role' | 'roleStartedAt' | 'studentMs' | 'examinerMs' | 'waitingMs' | 'budgetMs'>, now = Date.now()) {
  const delta = run.roleStartedAt ? Math.max(0, now - run.roleStartedAt.getTime()) : 0;
  return {
    studentMs: Math.min(run.budgetMs ?? 600000, run.studentMs + (run.role === 'STUDENT' ? (run.budgetMs ? Math.min(60000, delta) : delta) : 0)),
    examinerMs: run.examinerMs + (run.role === 'EXAMINER' ? delta : 0),
    waitingMs: run.waitingMs + (run.role === 'WAITING' ? delta : 0),
  };
}

@Injectable()
export class RecordingRunsService {
  constructor(private readonly prisma: PrismaService) {}

  private async locked(tx: Tx, userId: string, id: string) {
    await tx.$queryRaw`SELECT id FROM recording_runs WHERE id = ${id}::uuid FOR UPDATE`;
    const run = await tx.recordingRun.findUnique({ where: { id } });
    if (!run || run.userId !== userId) throw new NotFoundException('Recording run not found');
    return run;
  }
  private async quota(tx: Tx, run: RecordingRun) {
    const rows = await tx.recordingRun.findMany({ where: { userId: run.userId, quotaKey: run.quotaKey }, select: { startedAt: true, refundedAt: true, status: true, expiresAt: true } });
    const used = rows.filter((r) => r.startedAt && !r.refundedAt).length;
    const reserved = rows.filter((r) => !r.startedAt && r.status === 'RESERVED' && r.expiresAt.getTime() > Date.now()).length;
    return { used, reserved, limit: run.limitSnapshot, remaining: Math.max(0, run.limitSnapshot - used - reserved) };
  }
  private async view(tx: Tx, run: RecordingRun) {
    const attempt = await tx.attempt.findUnique({ where: { recordingRunId: run.id }, select: { id: true, recordings: { select: { id: true, status: true, durationMs: true }, take: 1 } } });
    return { ...run, ...projectClock(run), quota: await this.quota(tx, run), attemptId: attempt?.id, recording: attempt?.recordings[0] ?? null, serverNow: Date.now() };
  }
  async get(userId: string, id: string) {
    return this.prisma.$transaction(async (tx) => this.view(tx, await this.locked(tx, userId, id)));
  }
  async availability(userId: string, taskId: string, questionIndex: number, mode: 'EXAM' | 'PRACTICE', sessionId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const task = await tx.task.findUnique({ where: { id: taskId } });
      if (!task) throw new NotFoundException();
      await requireStudentBank(tx, userId, task.examId);
      const timing = task.timing as Record<string, number>;
      return this.quota(tx, { userId, quotaKey: `${mode}:${sessionId ?? 'practice'}:${taskId}:${questionIndex}`, limitSnapshot: mode === 'EXAM' ? 1 : Math.max(1, Math.min(20, timing.recordingLimit ?? 3)) } as RecordingRun);
    });
  }
  private async assertReviewer(tx: Tx, actorId: string, studentId?: string) {
    const actor = await tx.user.findUnique({ where: { id: actorId }, select: { role: true } });
    if (actor?.role === 'ADMIN') return;
    if (actor?.role !== 'TEACHER') throw new ForbiddenException();
    if (studentId && !await tx.classMember.findFirst({ where: { userId: studentId, removedAt: null, classroom: { ...assignedClass(actorId), deletedAt: null } } })) throw new ForbiddenException();
  }
  async reviews(actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertReviewer(tx, actorId);
      const actor = await tx.user.findUniqueOrThrow({ where: { id: actorId } });
      const members = actor.role === 'ADMIN' ? null : await tx.classMember.findMany({ where: { removedAt: null, classroom: { ...assignedClass(actorId), deletedAt: null } }, select: { userId: true } });
      const runs = await tx.recordingRun.findMany({ where: { status: 'REVIEW_REQUIRED', ...(members ? { userId: { in: members.map(m => m.userId) } } : {}) }, orderBy: { createdAt: 'desc' }, take: 50 });
      const users = await tx.user.findMany({ where: { id: { in: runs.map(r => r.userId) } }, select: { id: true, name: true, email: true } });
      return runs.map(r => ({ id: r.id, createdAt: r.createdAt, reason: r.reason, events: r.events, student: users.find(u => u.id === r.userId) }));
    });
  }
  async review(actorId: string, id: string, refund: boolean, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM recording_runs WHERE id = ${id}::uuid FOR UPDATE`;
      const run = await tx.recordingRun.findUnique({ where: { id } });
      if (!run) throw new NotFoundException();
      await this.assertReviewer(tx, actorId, run.userId);
      if (run.status !== 'REVIEW_REQUIRED') throw new ConflictException('Review already handled');
      const events = [...run.events as unknown as Event[], { id: randomUUID(), kind: 'REVIEW', at: new Date().toISOString(), actorId, refund, reason }];
      return tx.recordingRun.update({ where: { id }, data: { status: refund ? 'INTERRUPTED' : 'REVIEWED', refundedAt: refund ? new Date() : null, reason: refund ? 'DEVICE_INTERRUPTED' : 'REVIEW_NO_REFUND', events: JSON.parse(JSON.stringify(events)) } });
    });
  }
  async reserve(userId: string, input: ReserveInput) {
    if (input.mode === 'PRACTICE' && input.sessionId) throw new BadRequestException('Practice cannot use an exam session');
    return this.prisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
      if (actor?.role !== 'STUDENT') throw new ForbiddenException('Student access required');
      const quotaKey = `${input.mode}:${input.sessionId ?? 'practice'}:${input.taskId}:${input.questionIndex}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId + ':' + quotaKey}))`;
      const existing = await tx.recordingRun.findUnique({ where: { id: input.id } });
      if (existing) {
        if (existing.userId !== userId || existing.quotaKey !== quotaKey) throw new ConflictException('Recording key belongs to different content');
        return this.view(tx, existing);
      }
      const task = await tx.task.findUnique({ where: { id: input.taskId }, include: { learningMaterial: true } });
      if (!task) throw new NotFoundException('Task not found');
      if (input.mode === 'PRACTICE') {
        await requireStudentBank(tx, userId, task.examId);
        await requirePracticeWindow(tx,userId,task.id);
      }
      let unit = taskUnits(task).find((u) => u.index === input.questionIndex);
      let prompt = task.prompt;
      let taskType: string = task.taskType;
      let content = task.content;
      let teacherReference = task.teacherReference;
      let aiSettings = task.aiSettings;
      let learningMaterial: unknown = task.learningMaterial;
      let classId: string | null = null;
      let feedbackLocale: string | null = null;
      if (input.mode === 'EXAM') {
        if (!input.sessionId) throw new BadRequestException('Exam session required');
        const session = await tx.examSession.findFirst({ where: { id: input.sessionId, userId, status: 'IN_PROGRESS', endsAt: { gt: new Date() } }, include: { items: { orderBy: { order: 'asc' } } } });
        const item = session?.items.find((i) => !(i.state as unknown as ItemState).done);
        const state = item?.state as unknown as ItemState | undefined;
        unit = state?.units[state.unitIndex];
        if (!session || item?.taskId !== task.id || unit?.index !== input.questionIndex || !state?.startedAt || phaseAt(unit, state.startedAt, Date.now()).phase !== 'answering') throw new BadRequestException('Question is locked');
        prompt = state.task?.prompt ?? prompt;
        taskType = state.task?.taskType ?? taskType;
        content = (state.task?.content ?? content) as Prisma.JsonValue;
        teacherReference = (state.task?.teacherReference ?? null) as Prisma.JsonValue;
        aiSettings = (state.task?.aiSettings ?? {}) as Prisma.JsonValue;
        if (state.task && Object.hasOwn(state.task, 'learningMaterial')) learningMaterial = state.task.learningMaterial;
        classId = session.classId;
        feedbackLocale = (session.publicationSnapshot as { feedbackLocale?: string | null } | null)?.feedbackLocale ?? null;
      }
      if (input.mode === 'PRACTICE') {
        const privateExam = await tx.exam.findUnique({ where: { id: task.examId }, select: { classId: true } });
        if (privateExam?.classId) classId = privateExam.classId;
        const memberships = await tx.classMember.findMany({ where: { userId, removedAt: null, classroom: { deletedAt: null } }, select: { classId: true }, take: 2 });
        if (!classId && memberships.length === 1) classId = memberships[0]!.classId;
      }
      await assertClassOpen(tx, classId);
      if (input.practiceActivityId) {
        if (input.mode !== 'PRACTICE') throw new BadRequestException('Invalid practice activity');
        const activity = await tx.examSession.upsert({
          where: { id: input.practiceActivityId }, update: {},
          create: { id: input.practiceActivityId, userId, examId: task.examId, classId, mode: 'PRACTICE', status: 'IN_PROGRESS', publicationSnapshot: { taskId: task.id } },
        });
        const snapshot = activity.publicationSnapshot as { taskId?: string } | null;
        if (activity.mode !== 'PRACTICE' || activity.userId !== userId || activity.examId !== task.examId || snapshot?.taskId !== task.id || activity.status !== 'IN_PROGRESS') throw new ConflictException('Practice activity is unavailable');
      }
      if (!unit) throw new BadRequestException('Question is not available');
      if (taskType === 'LISTEN_AND_REPEAT' && !(content as { audio?: Array<{ index: number; url: string }> }).audio?.some(audio => audio.index === unit!.index && audio.url)) throw new BadRequestException('This repeat question needs an audio recording before students can answer');
      const questionVersion = createHash('sha256').update(JSON.stringify({ taskType, prompt, content, teacherReference, unit })).digest('hex');
      if (input.mode === 'PRACTICE' && ![1,6].includes(speakWiseKind(taskType))) {
        const prior = await previousTurn(tx,{userId,taskId:task.id,questionIndex:input.questionIndex});
        if (prior.questionVersion === questionVersion && prior.result?.status === 'review' && !prior.reviewed)
          throw new ConflictException({code:'REVIEW_REQUIRED',message:'A teacher must review this question first'});
      }
      feedbackLocale ??= (await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { locale: true } })).locale;
      const timing = task.timing as Record<string, number>;
      const limit = input.mode === 'EXAM' ? 1 : Math.max(1, Math.min(20, timing.recordingLimit ?? 3));
      const run = { userId, quotaKey, limitSnapshot: limit } as RecordingRun;
      const quota = await this.quota(tx, run);
      if (!quota.remaining) throw new ForbiddenException({ message: 'Recording quota exhausted', code: 'QUOTA_EXHAUSTED', quota });
      const created = await tx.recordingRun.create({ data: { id: input.id, userId, taskId: task.id, questionIndex: input.questionIndex, mode: input.mode, sessionId: input.sessionId, quotaKey, limitSnapshot: limit, budgetMs: unit.studentBudgetSec ? unit.studentBudgetSec * 1000 : null, expiresAt: new Date(Date.now() + 120000) } });
      // One exam attempt survives refunded device runs; the new authorised run reuses it.
      const oldAttempt = input.mode === 'EXAM' ? await tx.attempt.findFirst({ where: { userId, sessionId: input.sessionId, taskId: task.id, questionIndex: input.questionIndex } }) : null;
      if (oldAttempt) {
        if (await tx.recording.count({ where: { attemptId: oldAttempt.id } })) throw new ConflictException('Exam recording already received');
        await tx.attempt.update({ where: { id: oldAttempt.id }, data: { recordingRunId: created.id, status: 'IN_PROGRESS' } });
      } else await tx.attempt.create({ data: { userId, classId, practiceActivityId: input.practiceActivityId, taskId: task.id, questionIndex: input.questionIndex, mode: input.mode, sessionId: input.sessionId, recordingRunId: created.id, notes: input.notes, promptSnapshot: `${prompt}\nCurrent question:\n${unit.prompt}`, assessmentSnapshot: { taskType, content, teacherReference, aiSettings, learningMaterial, feedbackLocale, rubricVersion: 'speakwise-v3', questionVersion } as Prisma.InputJsonValue } });
      return this.view(tx, created);
    });
  }
  async event(userId: string, id: string, input: RunEventInput) {
    return this.prisma.$transaction(async (tx) => {
      const run = await this.locked(tx, userId, id);
      const events = run.events as unknown as Event[];
      const previous = events.find((e) => e.id === input.id);
      if (previous) {
        if (previous.kind !== input.kind || previous.role !== input.role || previous.durationMs !== input.durationMs || previous.signalPeak !== input.signalPeak || previous.evidence !== input.evidence) throw new ConflictException('Event key reused');
        return this.view(tx, run);
      }
      const now = new Date();
      let data: Prisma.RecordingRunUpdateInput = {};
      if (input.kind === 'START') {
        if (run.startedAt) return this.view(tx, run);
        if (run.status !== 'RESERVED' || run.expiresAt < now) throw new ConflictException('Recording reservation expired');
        data = { status: 'RECORDING', startedAt: now, role: run.budgetMs && input.role === 'WAITING' ? 'WAITING' : 'STUDENT', roleStartedAt: now, expiresAt: new Date(now.getTime() + 3600000) };
      } else if (input.kind === 'RESUME') {
        if (run.status !== 'SUSPENDED' || run.expiresAt < now) throw new ConflictException('Recording cannot be resumed');
        if (run.mode === 'EXAM' && !await tx.examSession.findFirst({ where: { id: run.sessionId ?? '', userId, status: 'IN_PROGRESS', endsAt: { gt: now } } })) throw new ConflictException('Assessment has ended');
        data = { status: 'RECORDING', role: run.budgetMs ? 'WAITING' : 'STUDENT', roleStartedAt: now };
      } else if (input.kind === 'CANCEL') {
        if (run.startedAt) throw new ConflictException('Started recordings cannot be cancelled');
        data = { status: 'CANCELLED', reason: 'MIC_NOT_STARTED' };
      } else {
        if (run.status !== 'RECORDING') throw new ConflictException('Recording is no longer active');
        const clock = projectClock(run);
        data = { ...clock, roleStartedAt: now };
        if (input.kind === 'SUSPEND') {
          if (input.durationMs === undefined || input.durationMs < run.studentMs || input.durationMs > clock.studentMs + 2000) throw new BadRequestException('Invalid recording checkpoint');
          data = { ...data, studentMs: Math.min(run.budgetMs ?? 600000, input.durationMs), signalPeak: Math.max(run.signalPeak, input.signalPeak ?? 0), role: 'WAITING', roleStartedAt: null, status: 'SUSPENDED' };
        } else if (input.kind === 'ROLE') {
          if (!run.budgetMs || !input.role) throw new BadRequestException('Role changes apply only to discussion');
          if (input.version !== run.version) throw new ConflictException('Clock changed; reload recording status');
          if (input.role === 'STUDENT') {
            const round = await tx.discussionRound.findFirst({ where: { runId: run.id }, orderBy: { index: 'desc' } });
            if (!round || round.status !== 'ready') throw new ConflictException('Request the examiner question before starting a student turn');
            if (clock.studentMs-round.studentEndMs >= 60000) throw new BadRequestException('End this turn before continuing');
            if (run.mode === 'EXAM' && !round.playCount) throw new ConflictException('Play the examiner question before answering');
          }
          if (input.durationMs !== undefined) {
            if (input.durationMs < run.studentMs || input.durationMs > clock.studentMs + 2000) throw new BadRequestException('Invalid student clock checkpoint');
            data.studentMs = Math.min(run.budgetMs, input.durationMs);
          }
          data.role = input.role;
        } else if (input.kind === 'DEVICE') {
          const verified = ['track-ended', 'recorder-error', 'permission-revoked'].includes(input.evidence ?? '') && now.getTime() - run.startedAt!.getTime() <= 600000 && !run.uploadHash;
          data = { ...data, status: verified ? 'INTERRUPTED' : 'REVIEW_REQUIRED', reason: verified ? 'DEVICE_INTERRUPTED' : 'INTERRUPTION_UNVERIFIED', refundedAt: verified ? now : null, stoppedAt: now, role: 'WAITING', roleStartedAt: null };
        } else {
          const durationMs = Math.min(600000, Math.max(0, input.durationMs ?? 0));
          if (run.budgetMs && durationMs > run.budgetMs) throw new BadRequestException('Student recording exceeds discussion budget');
          if (run.budgetMs) {
            const round = await tx.discussionRound.findFirst({ where: { runId: run.id }, orderBy: { index: 'desc' } });
            if (round && durationMs-round.studentEndMs > 62000) throw new BadRequestException('A student turn exceeds 60 seconds');
          }
          if (durationMs > now.getTime() - run.startedAt!.getTime() + 2000) throw new BadRequestException('Recording duration exceeds elapsed time');
          const reason = durationMs < 1000 ? 'TOO_SHORT' : (input.signalPeak ?? 0) < 0.008 ? 'BLANK' : 'RECORDED';
          data = { ...data, ...(run.budgetMs ? { studentMs: Math.min(run.budgetMs, durationMs) } : {}), status: 'STOPPED', stoppedAt: now, role: 'WAITING', roleStartedAt: null, durationMs, signalPeak: input.signalPeak ?? 0, reason };
        }
      }
      events.push({ id: input.id, kind: input.kind, at: now.toISOString(), ...(input.role ? { role: input.role } : {}), ...(input.evidence ? { evidence: input.evidence } : {}), durationMs: input.durationMs, signalPeak: input.signalPeak });
      const updated = await tx.recordingRun.update({ where: { id }, data: { ...data, version: { increment: 1 }, events: JSON.parse(JSON.stringify(events)) } });
      return this.view(tx, updated);
    });
  }
  async setLimit(userId: string, taskId: string, recordingLimit: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role !== 'ADMIN') throw new ForbiddenException();
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException();
    return this.prisma.task.update({ where: { id: taskId }, data: { timing: { ...(task.timing as object), recordingLimit } }, select: { id: true, timing: true } });
  }
}
