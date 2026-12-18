import { assignedClass } from '../users/class-access.js';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import type { DiscussionRound } from '@prisma/client';
import type { AiGateway } from '@speakingwise/ai';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { DiscussionProvider } from '../ai/discussion-provider.js';
import { probeTaskMedia } from '../exams/media-probe.js';

type Actor = { id: string; role?: string };
type DiscussionContent = { question?: string; followUp?: string; topic?: string; questions?: Array<{ text?: string }>; audio?: Array<{ index: number; url: string }> };
@Injectable()
export class DiscussionsService {
  constructor(private readonly db: PrismaService, private readonly storage: StorageService, private readonly provider: DiscussionProvider, private readonly config: ConfigService, @Inject('AI_GATEWAY') private readonly ai: AiGateway) {}
  private async owner(userId: string, runId: string, active = false) {
    const run = await this.db.recordingRun.findFirst({ where: { id: runId, userId }, include: { attempt: true, task: true } });
    const snapshot = run?.attempt?.assessmentSnapshot as { taskType?: string } | null;
    if (!run || (snapshot?.taskType ?? run.task.taskType) !== 'IELTS_PART_3' || !run.budgetMs) throw new NotFoundException('Discussion not found');
    if (active && (run.status !== 'RECORDING' || run.expiresAt < new Date() || run.role === 'STUDENT')) throw new ConflictException('Pause the student turn before requesting the examiner');
    if (active && run.mode === 'EXAM' && !await this.db.examSession.findFirst({ where: { id: run.sessionId ?? '', userId, status: 'IN_PROGRESS' }, select: { id: true } })) throw new ConflictException('Assessment has ended');
    return run;
  }
  private context(run: Awaited<ReturnType<DiscussionsService['owner']>>) {
    const snapshot = run.attempt?.assessmentSnapshot as { content?: DiscussionContent; teacherReference?: { discussionStrategy?: string } } | null;
    const content = snapshot?.content ?? run.task.content as DiscussionContent;
    const prompt = run.attempt?.promptSnapshot?.split('\nCurrent question:\n')[0] ?? run.task.prompt;
    return { opening: content.question || content.questions?.[0]?.text || prompt, openingAudio: content.audio?.find(item => item.index === 0)?.url, topic: content.topic || prompt, strategy: snapshot?.teacherReference?.discussionStrategy ?? '', backups: [content.followUp, ...(content.questions ?? []).slice(1).map(item => item.text)].filter((text): text is string => Boolean(text?.trim())) };
  }
  private visible(row: DiscussionRound) {
    return { id: row.id, index: row.index, status: row.status, studentEndMs: row.studentEndMs, audioEndMs: row.audioEndMs, studentText: row.studentText, question: row.question, source: row.source, model: row.model, promptVersion: row.promptVersion, errorCode: row.errorCode, playCount: row.playCount, studentAudioUrl: row.studentAudioKey ? `/speaking/api/discussions/rounds/${row.id}/audio/student` : null, examinerAudioUrl: row.examinerAudioKey ? `/speaking/api/discussions/rounds/${row.id}/audio/examiner` : null };
  }
  async history(actor: Actor, runId: string) {
    const run = await this.db.recordingRun.findUnique({ where: { id: runId }, include: { attempt: { select: { classId: true } } } });
    if (!run) throw new NotFoundException();
    if (run.userId !== actor.id && actor.role !== 'ADMIN') {
      if (actor.role !== 'TEACHER' || !run.attempt?.classId || !await this.db.speakingClass.findFirst({ where: { id: run.attempt.classId, ...assignedClass(actor.id) }, select: { id: true } })) throw new NotFoundException();
    }
    const rounds = await this.db.discussionRound.findMany({ where: { runId }, orderBy: { index: 'asc' } });
    return { runId, mode: run.mode, studentBudgetMs: run.budgetMs, singleTurnLimitMs: 60000, rounds: rounds.map(row => this.visible(row)) };
  }
  async forAttempt(actor: Actor, attemptId: string) {
    const attempt = await this.db.attempt.findUnique({ where: { id: attemptId }, select: { recordingRunId: true } });
    if (!attempt?.recordingRunId) throw new NotFoundException();
    return this.history(actor, attempt.recordingRunId);
  }
  async opening(userId: string, runId: string, requestId: string) {
    const run = await this.owner(userId, runId, true), context = this.context(run);
    const assetId = context.openingAudio?.match(/^\/speaking\/api\/task-assets\/([0-9a-f-]{36})$/i)?.[1];
    const asset = assetId ? await this.db.taskAsset.findFirst({ where: { id: assetId, examId: run.task.examId, kind: 'audio' } }) : null;
    const row = await this.db.discussionRound.upsert({ where: { runId_index: { runId, index: 0 } }, create: { id: randomUUID(), runId, requestId, index: 0, inputHash: 'opening', studentEndMs: 0, audioEndMs: 0, question: context.opening, source: 'teacher_opening', status: 'ready', ...(asset ? { examinerAudioKey: asset.objectKey, examinerMime: asset.mimeType } : {}) }, update: {} });
    return this.renderAudio(userId, row.id);
  }
  async next(userId: string, runId: string, input: { requestId: string; studentEndMs: number; audioEndMs: number }, file: Express.Multer.File | undefined) {
    const run = await this.owner(userId, runId, true);
    if (!file?.buffer.length) throw new BadRequestException('Student audio required');
    const inputHash = createHash('sha256').update(file.buffer).update(JSON.stringify([input.studentEndMs, input.audioEndMs])).digest('hex');
    const reservation = await this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM recording_runs WHERE id = ${runId}::uuid FOR UPDATE`;
      const previous = await tx.discussionRound.findUnique({ where: { runId_requestId: { runId, requestId: input.requestId } } });
      if (previous) {
        if (previous.inputHash !== inputHash) throw new ConflictException('Discussion request content changed');
        if (previous.status === 'ready') return { row: previous, cached: true };
        if (previous.leaseUntil && previous.leaseUntil > new Date()) throw new ConflictException('Discussion turn is already processing');
        if (previous.retries >= 3) throw new BadRequestException({ code: 'DISCUSSION_RETRY_LIMIT', message: 'Use a backup question after three failed requests' });
        const row = await tx.discussionRound.update({ where: { id: previous.id }, data: { status: 'pending', leaseUntil: new Date(Date.now()+180000), retries: { increment: 1 }, errorCode: null } });
        return { row, cached: false };
      }
      const last = await tx.discussionRound.findFirst({ where: { runId }, orderBy: { index: 'desc' } });
      if (!last || last.status !== 'ready') throw new ConflictException('Finish the previous examiner turn first');
      if (last.index >= 180) throw new BadRequestException({ code: 'DISCUSSION_TURN_LIMIT', message: 'The discussion has reached its turn limit' });
      const delta = input.studentEndMs-last.studentEndMs;
      if (delta < 1000 || delta > 62000 || input.studentEndMs > run.studentMs+1000 || input.studentEndMs > run.budgetMs! || input.audioEndMs <= last.audioEndMs || input.audioEndMs > 185000) throw new BadRequestException('A student turn must be between 1 and 60 seconds');
      const row = await tx.discussionRound.create({ data: { id: randomUUID(), runId, requestId: input.requestId, index: last.index+1, inputHash, studentEndMs: input.studentEndMs, audioEndMs: input.audioEndMs, leaseUntil: new Date(Date.now()+180000), retries: 1 } });
      return { row, cached: false };
    });
    if (reservation.cached) return this.visible(reservation.row);
    let row = reservation.row;
    try {
      if (!row.studentAudioKey) {
        const media = await probeTaskMedia(file.buffer, file.mimetype, this.config.get<string>('FFPROBE_PATH') || 'ffprobe');
        if (media.kind !== 'audio' || !media.durationSeconds || media.durationSeconds > 62) throw new BadRequestException('A student turn is at most 60 seconds');
        const before = await this.db.discussionRound.findFirst({ where: { runId, index: row.index-1 }, select: { audioEndMs: true } });
        if (Math.abs(media.durationSeconds*1000-(row.audioEndMs-(before?.audioEndMs ?? 0))) > 1500) throw new BadRequestException('Audio interval does not match the submitted segment');
        const key = `discussions/${runId}/${row.id}/student`;
        await this.storage.put(key, file.buffer, media.mimeType);
        row = await this.db.discussionRound.update({ where: { id: row.id }, data: { studentAudioKey: key, studentMime: media.mimeType } });
      }
      if (row.index > 24) {
        const context = this.context(run), question = context.backups[(row.index-1) % Math.max(1, context.backups.length)] ?? 'Can you explain your point in more detail?';
        row = await this.db.discussionRound.update({ where: { id: row.id }, data: { status: 'ready', leaseUntil: null, errorCode: 'AI_TURN_LIMIT_BACKUP', question, source: context.backups.length ? 'teacher_backup' : 'system_backup' } });
        return this.visible(row);
      }
      if (row.studentText === null) {
        if (this.ai.name === 'synthetic') throw new ServiceUnavailableException({ code: 'STT_UNAVAILABLE', message: 'Transcription is not configured; retry or use a backup question' });
        const transcript = await this.ai.transcribe({ audio: await this.storage.get(row.studentAudioKey!), mimeType: row.studentMime!, locale: 'en' });
        if (transcript.provider === 'synthetic') throw new ServiceUnavailableException({ code: 'STT_UNAVAILABLE', message: 'Transcription is unavailable' });
        row = await this.db.discussionRound.update({ where: { id: row.id }, data: { studentText: transcript.text.slice(0,16000), transcriptProvider: transcript.provider } });
      }
      if (!row.studentText?.trim()) throw new BadRequestException({ code: 'NO_VALID_TURN', message: 'No recognizable answer; use a backup question or continue speaking' });
      if (!row.question) {
        const context = this.context(run), history = await this.db.discussionRound.findMany({ where: { runId, index: { lt: row.index } }, orderBy: { index: 'asc' } });
        const turns = history.flatMap(item => [...(item.studentText ? [{ role: 'STUDENT' as const, text: item.studentText }] : []), ...(item.question ? [{ role: 'EXAMINER' as const, text: item.question }] : [])]);
        const question = await this.provider.nextQuestion({ topic: context.topic, strategy: context.strategy, turns: [...turns, { role: 'STUDENT', text: row.studentText }] });
        row = await this.db.discussionRound.update({ where: { id: row.id }, data: { question: question.question, model: question.model, promptVersion: question.promptVersion, source: 'ai' } });
      }
      await this.db.discussionRound.update({ where: { id: row.id }, data: { status: 'ready', leaseUntil: null, errorCode: null } });
      return this.renderAudio(userId, row.id);
    } catch (error) {
      const response = error instanceof BadRequestException || error instanceof ServiceUnavailableException ? error.getResponse() : null;
      const code = response && typeof response === 'object' && 'code' in response ? String(response.code) : 'DISCUSSION_SERVICE_ERROR';
      await this.db.discussionRound.update({ where: { id: row.id }, data: { status: 'failed', errorCode: code, leaseUntil: null } });
      if (error instanceof BadRequestException || error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException({ code, message: 'Discussion service unavailable; retry the same turn or choose a backup question' });
    }
  }
  async backup(userId: string, roundId: string) {
    const row = await this.db.discussionRound.findUnique({ where: { id: roundId } });
    if (!row) throw new NotFoundException();
    const run = await this.owner(userId, row.runId, true);
    if (row.status === 'ready') return this.visible(row);
    if (row.leaseUntil && row.leaseUntil > new Date()) throw new ConflictException('The current request is still processing');
    const context = this.context(run), question = context.backups[(row.index-1) % Math.max(1, context.backups.length)] ?? 'Can you explain your point in more detail?';
    await this.db.discussionRound.update({ where: { id: row.id }, data: { question, source: context.backups.length ? 'teacher_backup' : 'system_backup', status: 'ready', model: null, promptVersion: null, leaseUntil: null } });
    return this.renderAudio(userId, row.id);
  }
  async renderAudio(userId: string, roundId: string) {
    let row = await this.db.discussionRound.findUnique({ where: { id: roundId } });
    if (!row) throw new NotFoundException();
    await this.owner(userId, row.runId);
    if (!row.question || row.status !== 'ready' || row.examinerAudioKey || row.ttsAttempts >= 3) return this.visible(row);
    const claimed = await this.db.discussionRound.updateMany({ where: { id: row.id, examinerAudioKey: null, ttsAttempts: { lt: 3 }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }] }, data: { leaseUntil: new Date(Date.now()+90000), ttsAttempts: { increment: 1 } } });
    if (!claimed.count) return this.visible(row);
    try {
      const audio = await this.provider.speak(row.question);
      const media = await probeTaskMedia(audio.bytes, audio.mime, this.config.get<string>('FFPROBE_PATH') || 'ffprobe');
      if (media.kind !== 'audio' || (media.durationSeconds ?? Infinity) > 90) throw new Error('Invalid examiner audio');
      const key = `discussions/${row.runId}/${row.id}/examiner`; await this.storage.put(key, audio.bytes, audio.mime);
      row = await this.db.discussionRound.update({ where: { id: row.id }, data: { examinerAudioKey: key, examinerMime: audio.mime, leaseUntil: null, errorCode: null } });
    } catch { row = await this.db.discussionRound.update({ where: { id: row.id }, data: { leaseUntil: null, errorCode: 'TTS_UNAVAILABLE' } }); }
    return this.visible(row);
  }
  async play(userId: string, roundId: string, requestId: string) {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM discussion_rounds WHERE id=${roundId}::uuid FOR UPDATE`;
      const row = await tx.discussionRound.findUnique({ where: { id: roundId }, include: { run: true } });
      if (!row || row.run.userId !== userId || row.status !== 'ready') throw new NotFoundException();
      if (row.run.mode === 'EXAM' && row.playRequestId && row.playRequestId !== requestId) throw new ConflictException('Examiner replay is disabled in assessments');
      if (row.playRequestId === requestId) return { allowed: true };
      await tx.discussionRound.update({ where: { id: roundId }, data: { playRequestId: requestId, playCount: { increment: 1 } } });
      return { allowed: true };
    });
  }
  async audio(actor: Actor, roundId: string, role: 'student' | 'examiner') {
    const row = await this.db.discussionRound.findUnique({ where: { id: roundId } }); if (!row) throw new NotFoundException();
    await this.history(actor, row.runId);
    const key = role === 'student' ? row.studentAudioKey : row.examinerAudioKey, mime = role === 'student' ? row.studentMime : row.examinerMime;
    if (!key || !mime) throw new NotFoundException();
    return { bytes: await this.storage.get(key), mime };
  }
}
