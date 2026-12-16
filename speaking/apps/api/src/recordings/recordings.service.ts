import { requirePracticeWindow } from '../exams/bank-access.js';
import { checkSpeakingCredit } from '../ai/speaking-credits.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';

import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { publicScore } from '../common/public-score.js';
import { readTeachingAiSettings } from '../ai/teaching-settings.js';
import { ConfigService } from '@nestjs/config';
import { probeTaskMedia } from '../exams/media-probe.js';

export const SPEAKING_SCORING_QUEUE = 'speaking-scoring';

export interface UploadRecordingInput {
  durationMs: number;
  runId: string;
}

@Injectable()
export class RecordingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RecordingsService.name);
  private dispatchTimer?: ReturnType<typeof setInterval>;
  private dispatching = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @InjectQueue(SPEAKING_SCORING_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService = new ConfigService(),
  ) {}

  onModuleInit() {
    if (process.env.GRADING_ROLE === 'api') return;
    this.dispatchTimer = setInterval(() => { void this.dispatchPending().catch(() => this.logger.warn('Recording queue dispatch will retry')); }, 10000);
    this.dispatchTimer.unref();
  }
  onModuleDestroy() { if (this.dispatchTimer) clearInterval(this.dispatchTimer); }
  async dispatchPending() {
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      const runs = await this.prisma.recordingRun.findMany({ where: { queuePending: true, status: 'RECEIVED' }, take: 20, include: { attempt: { select: { recordings: { select: { id: true }, take: 1 } } } } });
      for (const run of runs) {
        const recordingId = run.attempt?.recordings[0]?.id;
        if (!recordingId) continue;
        await this.queue.add('transcribe', { recordingId }, { jobId: `recording-${recordingId}`, attempts: 10, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: false, removeOnFail: false });
        await this.prisma.recordingRun.update({ where: { id: run.id }, data: { queuePending: false } });
      }
      const scoring = await this.prisma.recording.findMany({ where: { scoreQueuePending: true }, select: { id: true } , take: 20 });
      for (const recording of scoring) {
        await this.queue.add('score', { recordingId: recording.id }, { jobId: `score-${recording.id}`, attempts: 10, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: false, removeOnFail: false });
        await this.prisma.recording.updateMany({ where: { id: recording.id, scoreQueuePending: true }, data: { scoreQueuePending: false } });
      }
    } finally { this.dispatching = false; }
  }

  async audio(userId: string, recordingId: string) {
    const recording = await this.prisma.recording.findFirst({
      where: { id: recordingId, attempt: { userId } },
      select: { objectKey: true, mimeType: true },
    });
    if (!recording || recording.objectKey === 'pending') {
      throw new NotFoundException({ message: 'Recording not found' });
    }
    return { buffer: await this.storage.get(recording.objectKey), mimeType: recording.mimeType };
  }

  async upload(
    userId: string,
    attemptId: string,
    file: Express.Multer.File | undefined,
    input: UploadRecordingInput,
  ) {
    if (!file || !Buffer.isBuffer(file.buffer)) {
      throw new BadRequestException({ message: 'Missing audio file' });
    }
    if (!/^audio\/(webm|wav|x-wav|wave|mpeg|mp3|ogg|mp4|x-m4a)(?:;|$)/i.test(file.mimetype) || file.buffer.length > 25 * 1024 * 1024) throw new BadRequestException('Unsupported audio file');

    const attempt = await this.prisma.attempt.findUnique({
      where: { id: attemptId },
      include: { recordingRun: true },
    });

    if (!attempt) {
      throw new NotFoundException({ message: 'Attempt not found' });
    }

    if (attempt.userId !== userId) {
      throw new ForbiddenException({ message: 'Not your attempt' });
    }

    const runId = attempt.recordingRunId;
    if (!runId) throw new BadRequestException({ message: 'Recording run required', code: 'RECORDING_RUN_REQUIRED' });
    if (input.runId !== runId) throw new ConflictException({ message: 'Upload belongs to an earlier recording run', code: 'RECORDING_RUN_CHANGED' });
    const declaredMime = file.mimetype.split(';')[0]!.trim().toLowerCase().replace(/^audio\/(?:x-wav|wave)$/, 'audio/wav').replace(/^audio\/mp3$/, 'audio/mpeg').replace(/^audio\/x-m4a$/, 'audio/mp4');
    if (attempt.recordingRun?.status === 'RECEIVED') {
      const canonicalHash = createHash('sha256').update(file.buffer).update(`:${declaredMime}:${input.durationMs}`).digest('hex');
      const originalHash = createHash('sha256').update(file.buffer).update(`:${file.mimetype}:${input.durationMs}`).digest('hex');
      if ([canonicalHash, originalHash].includes(attempt.recordingRun.uploadHash ?? '')) {
        const received = await this.prisma.recording.findFirst({ where: { attemptId }, select: { id: true } });
        if (received) return this.findOne(userId, received.id);
      }
    }
    if (!file.buffer.length && !['BLANK', 'TOO_SHORT'].includes(attempt.recordingRun?.reason ?? '')) throw new BadRequestException('Missing audio data');
    if (file.buffer.length) {
      const media = await probeTaskMedia(file.buffer, file.mimetype, this.config.get<string>('FFPROBE_PATH') || 'ffprobe');
      if (media.kind !== 'audio' || media.durationSeconds === null || Math.abs(media.durationSeconds*1000-input.durationMs) > 2000) throw new BadRequestException('Audio duration does not match the authorised recording');
      file.mimetype = media.mimeType;
    }
    const hash = createHash('sha256').update(file.buffer).update(`:${file.mimetype}:${input.durationMs}`).digest('hex');
    const claim = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM recording_runs WHERE id = ${runId}::uuid FOR UPDATE`;
      const run = await tx.recordingRun.findUniqueOrThrow({ where: { id: runId } });
      if (run.uploadHash && run.uploadHash !== hash) throw new ConflictException({ message: 'Same recording key has different audio', code: 'AUDIO_CONFLICT' });
      const existing = await tx.recording.findFirst({ where: { attemptId } });
      if (run.status === 'RECEIVED' && existing) return { recording: existing, received: true, reason: run.reason };
      if (attempt.practiceActivityId) {
        const [paper] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM exam_sessions WHERE id=${attempt.practiceActivityId}::uuid FOR UPDATE`;
        if (paper?.status !== 'IN_PROGRESS') throw new ConflictException('Activity already submitted');
      }
      if (!['STOPPED', 'UPLOADING'].includes(run.status) || run.refundedAt) throw new ConflictException('Stop the authorised recording before upload');
      if (input.durationMs !== run.durationMs) throw new ConflictException('Audio duration differs from stopped recording');
      if (run.uploadLeaseUntil && run.uploadLeaseUntil.getTime() > Date.now()) throw new ConflictException({ message: 'Upload is already in progress; check status', code: 'UPLOAD_IN_PROGRESS' });
      const recording = existing ?? await tx.recording.create({ data: { attemptId, objectKey: 'pending', mimeType: file.mimetype, durationMs: run.durationMs, sizeBytes: file.buffer.length } });
      const leaseUntil = new Date(Date.now() + 120000);
      await tx.recordingRun.update({ where: { id: runId }, data: { status: 'UPLOADING', uploadHash: hash, uploadLeaseUntil: leaseUntil } });
      return { recording, received: false, reason: run.reason, leaseUntil };
    });
    const recording = claim.recording;
    if (!claim.received) {
      try {
        const extension = file.mimetype.includes('mp4') ? 'm4a' : file.mimetype.includes('ogg') ? 'ogg' : file.mimetype.includes('wav') ? 'wav' : 'webm';
        const objectKey = this.storage.buildKey(userId, attemptId, recording.id, extension);
        await this.storage.put(objectKey, file.buffer, file.mimetype);
        const unscorable = ['BLANK', 'TOO_SHORT'].includes(claim.reason ?? '');
        await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.recordingRun.updateMany({ where: { id: runId, status: 'UPLOADING', uploadLeaseUntil: claim.leaseUntil }, data: { status: 'RECEIVED', uploadLeaseUntil: null, queuePending: !unscorable } });
          if (!claimed.count) throw new ConflictException('Upload lease changed; check recording status');
          await tx.recording.update({ where: { id: recording.id }, data: { objectKey, status: unscorable ? 'FAILED' : 'UPLOADED', error: unscorable ? claim.reason : null } });
          await tx.attempt.update({ where: { id: attemptId }, data: { status: unscorable ? 'FAILED' : 'SUBMITTED', submittedAt: new Date() } });
        });
      } catch (error) {
        await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.recordingRun.updateMany({ where: { id: runId, status: 'UPLOADING', uploadLeaseUntil: claim.leaseUntil }, data: { status: 'STOPPED', uploadLeaseUntil: null } });
          if (claimed.count) await tx.recording.update({ where: { id: recording.id }, data: { status: 'FAILED', error: error instanceof Error ? error.message : 'Upload failed' } });
        });
        throw error;
      }
    }
    if (!['BLANK', 'TOO_SHORT'].includes(claim.reason ?? '')) {
      // A stable retained job ID closes the storage/queue crash gap without double scoring.
      await this.dispatchPending();
    }
    return this.findOne(userId, recording.id);
  }

  async findOne(userId: string, recordingId: string) {
    const recording = await this.prisma.recording.findUnique({
      where: { id: recordingId },
      include: {
        transcript: true,
        attempt: {
          select: {
            userId: true,
            id: true,
            mode: true,
            sessionId: true,
            practiceActivityId: true,
            score: {
              select: {
                overall: true,
                dimensions: true,
                details: true,
                sampleAnswer: true,
                model: true,
                promptVersion: true,
                feedback: { orderBy: { order: 'asc' } },
              },
            },
          },
        },
      },
    });

    if (!recording || recording.attempt.userId !== userId) {
      throw new NotFoundException({ message: 'Recording not found' });
    }

    const score = publicScore(recording.attempt.score);
    const canRequestScore = recording.attempt.mode === 'PRACTICE' || Boolean(recording.attempt.sessionId && await this.prisma.examSession.findFirst({ where: { id: recording.attempt.sessionId, userId, status: 'SUBMITTED' }, select: { id: true } }));

    return {
      id: recording.id,
      status: recording.status,
      durationMs: recording.durationMs,
      error: recording.error,
      createdAt: recording.createdAt,
      practiceActivityId: recording.attempt.practiceActivityId,
      scoreRequested: Boolean(recording.scoreRequestedAt),
      canRequestScore,
      transcript: recording.transcript
        ? {
            text: recording.transcript.text,
            language: recording.transcript.language,
            segments: recording.transcript.segments,
            provider: recording.transcript.provider,
          }
        : null,
      score: score
        ? {
            overall: score.overall,
            dimensions: score.dimensions,
            details: score.details,
            sampleAnswer: score.sampleAnswer,
            model: score.model,
            promptVersion: score.promptVersion,
            provider:
              typeof score.details === 'object' && score.details !== null
                ? ((score.details as Record<string, unknown>).provider as string | undefined)
                : undefined,
            feedback: score.feedback.map((item) => ({
              kind: item.kind,
              title: item.title,
              body: item.body,
            })),
          }
        : null,
    };
  }

  async retry(userId: string, recordingId: string) {
    const recording = await this.prisma.recording.findFirst({ where: { id: recordingId, attempt: { userId } }, select: { id: true, status: true, attemptId: true, objectKey: true, error: true, scoreRequestedAt: true } });
    if (!recording) throw new NotFoundException('Recording not found');
    if (recording.error === 'NO_VALID_ANSWER') throw new BadRequestException('No valid answer to score');
    const run = await this.prisma.recordingRun.findFirst({ where: { attempt: { id: recording.attemptId } } });
    if (run && ['BLANK', 'TOO_SHORT'].includes(run.reason ?? '')) throw new BadRequestException('This recording cannot be scored');
    if (recording.status !== 'FAILED' || recording.objectKey === 'pending') throw new BadRequestException('Only failed uploaded recordings can be retried');
    if (recording.scoreRequestedAt) await this.prisma.$transaction(tx => checkSpeakingCredit(tx, recording.attemptId));
    const claimed = await this.prisma.recording.updateMany({ where: { id: recordingId, status: 'FAILED' }, data: { status: 'UPLOADED', error: null } });
    if (!claimed.count) throw new BadRequestException('Retry already started');
    try {
      await this.prisma.attempt.update({ where: { id: recording.attemptId }, data: { status: 'SUBMITTED' } });
      await this.queue.add('score', { recordingId }, { removeOnComplete: 100, removeOnFail: 200 });
    } catch (error) {
      await this.prisma.recording.update({ where: { id: recordingId }, data: { status: 'FAILED' } });
      await this.prisma.attempt.update({ where: { id: recording.attemptId }, data: { status: 'FAILED' } });
      throw error;
    }
    return this.findOne(userId, recordingId);
  }
  async requestScore(userId: string, recordingId: string, requestId: string, transcriptConfirmed = false) {
    await this.prisma.$transaction(async tx => {
      const target = await tx.recording.findFirst({ where: { id: recordingId, attempt: { userId } }, select: { attempt: { select: { practiceActivityId: true } } } });
      if (target?.attempt.practiceActivityId) await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id=${target.attempt.practiceActivityId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM recordings WHERE id = ${recordingId}::uuid FOR UPDATE`;
      const recording = await tx.recording.findFirst({ where: { id: recordingId, attempt: { userId } }, include: { attempt: { select: { id: true, taskId:true, sessionId: true, practiceActivityId: true, mode: true, assessmentSnapshot: true, score: { select: { id: true } } } } } });
      if (!recording) throw new NotFoundException('Recording not found');
      if (recording.objectKey === 'pending' || ['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(recording.error ?? '')) throw new BadRequestException('No valid answer to score');
      if (recording.attempt.mode === 'EXAM') {
        if (!recording.attempt.sessionId) throw new BadRequestException('Assessment session is missing');
        const session = await tx.examSession.findFirst({ where: { id: recording.attempt.sessionId, userId, status: 'SUBMITTED' }, select: { id: true } });
        if (!session) throw new BadRequestException('Submit the whole assessment before requesting scores');
      }
      if (recording.attempt.mode === 'PRACTICE') {
        await requirePracticeWindow(tx,userId,recording.attempt.taskId);
        const snapshot = recording.attempt.assessmentSnapshot as {rubricVersion?:string} | null;
        if (snapshot?.rubricVersion === 'speakwise-v3' && !recording.scoreRequestedAt) {
          if (!transcriptConfirmed) throw new BadRequestException('Confirm the transcript before scoring');
          const group = recording.attempt.practiceActivityId;
          const unchecked = await tx.recording.count({where:{
            ...(group ? {attempt:{practiceActivityId:group,userId}} : {id:recordingId}),
            OR: [{error:null},{error:{notIn:['BLANK','TOO_SHORT','NO_VALID_ANSWER']}}],
            transcript: null,
          }});
          if (unchecked) throw new ConflictException('Wait for all transcripts before scoring');
        }
      }
      const reused = await tx.recording.findUnique({ where: { scoreRequestId: requestId }, select: { id: true } });
      if (reused && reused.id !== recordingId) throw new ConflictException('Score request belongs to another recording');
      if (recording.attempt.practiceActivityId) {
        const activity = recording.attempt.practiceActivityId;
        const row = await tx.examSession.findFirstOrThrow({ where: { id: activity, userId, mode: 'PRACTICE' } });
        if (row.status === 'SUBMITTED') return;
        await checkSpeakingCredit(tx, recording.attemptId);
        if (await tx.recording.count({ where: { attempt: { practiceActivityId: activity }, objectKey: 'pending' } })) throw new ConflictException('Wait for all uploads to finish');
        const recordings = await tx.recording.findMany({ where: { attempt: { practiceActivityId: activity, userId }, objectKey: { not: 'pending' }, OR: [{ error: null }, { error: { notIn: ['BLANK','TOO_SHORT','NO_VALID_ANSWER'] } }] }, select: { id: true } });
        for (const answer of recordings) await tx.recording.updateMany({ where: { id: answer.id, scoreRequestedAt: null }, data: { scoreRequestedAt: new Date(), scoreRequestId: answer.id, scoreQueuePending: true } });
        await tx.examSession.update({ where: { id: activity }, data: { status: 'SUBMITTED', submittedAt: new Date() } });
        return;
      }
      if (recording.attempt.score || recording.scoreRequestedAt) return;
      await tx.$queryRaw`SELECT id FROM attempts WHERE id=${recording.attempt.id}::uuid FOR UPDATE`;
      if (recording.attempt.mode === 'PRACTICE') {
        const settings = readTeachingAiSettings((recording.attempt.assessmentSnapshot as { aiSettings?: unknown } | null)?.aiSettings);
        const used = await tx.speakingAiRequest.count({ where: { attemptId: recording.attempt.id, kind: 'score', OR: [{ status: 'complete' }, { leaseUntil: { gt: new Date() } }] } });
        if (used >= settings.scoreLimit) throw new ForbiddenException({ code: 'AI_QUOTA_EXHAUSTED', message: 'Scoring allowance exhausted' });
      }
      await checkSpeakingCredit(tx, recording.attemptId);
      await tx.recording.update({ where: { id: recordingId }, data: { scoreRequestedAt: new Date(), scoreRequestId: requestId, scoreQueuePending: true } });
    });
    await this.dispatchPending();
    return this.findOne(userId, recordingId);
  }
}
