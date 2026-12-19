import { checkSpeakingCredit, prepareSpeakingCharge, settleSpeakingAssessment, SpeakingCreditError, type SpeakingCreditHold } from '../ai/speaking-credits.js';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';

import { Prisma } from '@prisma/client';

import type { AiGateway, TranscriptResult } from '@speakingwise/ai';
import { taskUnits } from '@speakingwise/shared';

import { PrismaService } from '../prisma/prisma.service.js';
import { evaluateSpeakWise, commitTurn } from './speakwise.js';
import { publicCafp, studentSpeakWise } from '../common/public-score.js';
import { timingEvidence } from './timing-evidence.js';
import { readTeachingAiSettings } from '../ai/teaching-settings.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { StorageService } from '../storage/storage.service.js';
import { SPEAKING_SCORING_QUEUE } from '../recordings/recordings.service.js';

/** Prisma 的 Json 欄位只接受 InputJsonValue，這裡集中處理轉型。 */
function toJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

/** 強項與建議的標題，跟回饋內文用同一種語言。 */
const FEEDBACK_TITLES: Record<string, { strength: string; improvement: string }> = {
  'zh-TW': { strength: '做得好', improvement: '可以更好' },
  en: { strength: 'What worked', improvement: 'What to improve' },
  vi: { strength: 'Điểm tốt', improvement: 'Có thể cải thiện' },
};

/** 資料庫 enum 轉成 shared 的語言代碼。 */
function localeFromEnum(value: string): string {
  if (value === 'EN') return 'en';
  if (value === 'VI') return 'vi';
  return 'zh-TW';
}

interface ScoringJob {
  recordingId: string;
}

@Injectable()
@Processor(SPEAKING_SCORING_QUEUE, {concurrency:12})
export class ScoringProcessor extends WorkerHost {
  private readonly logger = new Logger(ScoringProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly realtime: RealtimeGateway,
    @Inject('AI_GATEWAY') private readonly ai: AiGateway,
  ) {
    super();
  }

  async process(job: Job<ScoringJob>): Promise<void> {
    const { recordingId } = job.data;

    const recording = await this.prisma.recording.findUnique({
      where: { id: recordingId },
      include: {
        transcript: true,
        attempt: {
          select: {
            id: true,
            score: { select: { id: true } },
            status: true,
            mode: true,
            sessionId: true, classId:true,
            practiceActivityId: true,
              startedAt: true,
            userId: true,
            taskId: true,
            questionIndex: true,
            promptSnapshot: true,
            assessmentSnapshot: true,
            user: { select: { locale: true } },
          },
        },
      },
    });

    if (!recording) {
      this.logger.warn(`找不到錄音 ${recordingId}，略過`);
      return;
    }
    if (recording.attempt.status === 'SCORED' || recording.attempt.score) return;

    const userId = recording.attempt.userId;
    const locale = localeFromEnum((recording.attempt.assessmentSnapshot as { feedbackLocale?: string | null } | null)?.feedbackLocale ?? recording.attempt.user.locale);
    const processingToken = randomUUID();
    const claimed = await this.prisma.recording.updateMany({ where: { id: recordingId, attempt: { score: null }, OR: [{ processingLeaseUntil: null }, { processingLeaseUntil: { lte: new Date() } }] }, data: { processingToken, processingLeaseUntil: new Date(Date.now() + 360000) } });
    if (!claimed.count) {
      if (await this.prisma.score.findUnique({ where: { attemptId: recording.attempt.id }, select: { id: true } })) return;
      throw new Error('Recording processing is already in progress');
    }

    let hold: SpeakingCreditHold | undefined;
    try {
      await this.prisma.attempt.update({
        where: { id: recording.attempt.id },
        data: { status: 'SUBMITTED' },
      });
      await this.prisma.recording.update({
        where: { id: recordingId },
        data: { status: 'TRANSCRIBING' },
      });

      if (recording.scoreRequestedAt && !recording.transcript)
        await this.prisma.$transaction(tx => checkSpeakingCredit(tx, recording.attempt.id));
      const transcript: TranscriptResult = recording.transcript ? {
        text: recording.transcript.text, language: recording.transcript.language,
        segments: recording.transcript.segments as unknown as TranscriptResult['segments'], words: recording.transcript.words as unknown as TranscriptResult['words'], provider: recording.transcript.provider,
      } : await this.ai.transcribe({ audio: await this.storage.get(recording.objectKey), mimeType: recording.mimeType, locale: 'en' });
      if (transcript.provider === 'synthetic') {
        await this.prisma.recording.update({ where: { id: recordingId }, data: { status: 'FAILED', error: 'AI_UNAVAILABLE' } });
        await this.prisma.attempt.update({ where: { id: recording.attempt.id }, data: { status: 'FAILED' } });
        this.realtime.emitToUser(userId, 'score:failed', { recordingId, message: 'AI_UNAVAILABLE' });
        return;
      }

      await this.prisma.transcript.upsert({
        where: { recordingId },
        create: {
          recordingId,
          text: transcript.text,
          language: transcript.language,
          segments: toJson(transcript.segments),
          words: toJson(transcript.words),
          provider: transcript.provider,
        },
        // Retries must not replace the transcript the student has already heard and confirmed.
        update: {},
      });

      await this.prisma.recording.update({
        where: { id: recordingId },
        data: { status: 'TRANSCRIBED' },
      });

      this.realtime.emitToUser(userId, 'transcript:ready', {
        recordingId,
        text: transcript.text,
        segments: transcript.segments,
        provider: transcript.provider,
      });

      if (!transcript.text.trim()) {
        await this.prisma.recording.update({ where: { id: recordingId }, data: { status: 'FAILED', error: 'NO_VALID_ANSWER' } });
        await this.prisma.attempt.update({ where: { id: recording.attempt.id }, data: { status: 'FAILED' } });
        await this.prisma.$transaction(tx => settleSpeakingAssessment(tx, recording.attempt));
        this.realtime.emitToUser(userId, 'score:failed', { recordingId, message: 'NO_VALID_ANSWER' });
        return;
      }
      const requested = await this.prisma.recording.findUnique({ where: { id: recordingId }, select: { scoreRequestedAt: true } });
      if (!requested?.scoreRequestedAt) return;
      if (recording.attempt.mode === 'EXAM' && (!recording.attempt.sessionId || !await this.prisma.examSession.findFirst({ where: { id: recording.attempt.sessionId, userId, status: 'SUBMITTED' }, select: { id: true } }))) return;
      await this.prisma.attempt.update({ where: { id: recording.attempt.id }, data: { status: 'SCORING' } });

      const task = await this.prisma.task.findUnique({
        where: { id: recording.attempt.taskId },
      });

      const settings = readTeachingAiSettings((recording.attempt.assessmentSnapshot as { aiSettings?: unknown } | null)?.aiSettings);
      const discussion = await this.prisma.discussionRound.findMany({ where: { run: { attempt: { id: recording.attempt.id } } }, orderBy: { index: 'asc' }, select: { question: true, studentText: true } });
      hold = await this.prisma.$transaction(tx => prepareSpeakingCharge(tx, recording.attempt.id));
      const useToolkit = (recording.attempt.assessmentSnapshot as {rubricVersion?:string} | null)?.rubricVersion === 'speakwise-v3';
      const timing = timingEvidence(transcript, recording.durationMs);
      const score = useToolkit
        ? await evaluateSpeakWise(this.prisma, this.ai, recording.attempt, transcript.text, discussion, timing)
        : await this.ai.score({
            batchKey: recording.attempt.mode==='EXAM' && recording.attempt.classId ? [recording.attempt.classId,recording.attempt.taskId,recording.attempt.questionIndex,locale].join(':') : undefined,
            transcript: transcript.text,
            taskType: (recording.attempt.assessmentSnapshot as { taskType?: string } | null)?.taskType ?? task?.taskType ?? 'UNKNOWN',
            prompt: recording.attempt.promptSnapshot ? [recording.attempt.promptSnapshot, JSON.stringify({ material: (recording.attempt.assessmentSnapshot as { content?: unknown } | null)?.content ?? {}, teacherGradingReference: (recording.attempt.assessmentSnapshot as { teacherReference?: unknown } | null)?.teacherReference ?? null, teacherFeedbackFocus: settings.scorePrompt, discussionTurns: discussion })].join('\nTask material:\n') : (task ? [task.prompt, JSON.stringify(task.content), 'Current question:', taskUnits(task).find((unit) => unit.index === recording.attempt.questionIndex)?.prompt ?? task.prompt].join('\n') : ''),
            locale,
          });
      if (score.provider === 'synthetic') throw new Error('AI_UNAVAILABLE');

      const reservation = hold;
      await this.prisma.$transaction(async tx => {
        const owned = await tx.recording.updateMany({
          where: { id: recordingId, processingToken, processingLeaseUntil: { gt: new Date() } },
          data: { error: null },
        });
        if (!owned.count) throw new Error('Recording scoring lease expired');
        if ('speakWise' in score) await commitTurn(tx,recording.attempt,score);
        const scoreRow = await tx.score.create({
          data: {
            attemptId: recording.attempt.id,
            overall: score.overall,
            dimensions: toJson(score.dimensions),
            details: toJson({
              provider: score.provider,
              strengths: score.strengths,
              improvements: score.improvements,
              ...('cafp' in score && score.cafp ? { cafp: score.cafp } : {}),
              ...('speakWise' in score ? { speakWise:score.speakWise,privateTurn:score.privateTurn,gradedTranscript:transcript.text } : {}),
              questionSnapshot: recording.attempt.assessmentSnapshot ?? null,
              timingEvidence: timing,
            }),
            sampleAnswer: 'sampleAnswer' in score ? score.sampleAnswer ?? null : null,
            model: score.model,
            promptVersion: score.promptVersion,
          },
          select: { id: true },
        });

        const titles = FEEDBACK_TITLES[locale] ?? FEEDBACK_TITLES['zh-TW']!;

        const feedbackRows = [
          ...score.strengths.map((body, index) => ({
            kind: 'strength',
            title: titles.strength,
            body,
            order: index,
          })),
          ...score.improvements.map((body, index) => ({
            kind: 'improvement',
            title: titles.improvement,
            body,
            order: score.strengths.length + index,
          })),
        ];

        if (feedbackRows.length > 0) {
          await tx.feedback.createMany({
            data: feedbackRows.map((row) => ({
              ...row,
              scoreId: scoreRow.id,
              locale:
                locale === 'en'
                  ? ('EN' as const)
                  : locale === 'vi'
                    ? ('VI' as const)
                    : ('ZH_TW' as const),
            })),
          });
        }

        await tx.attempt.update({
          where: { id: recording.attempt.id },
          data: { status: 'SCORED' },
        });
        await settleSpeakingAssessment(tx, recording.attempt, score.overall === null ? undefined : reservation);

      });

      this.realtime.emitToUser(userId, 'score:ready', {
        recordingId,
        attemptId: recording.attempt.id,
        overall: 'speakWise' in score && score.speakWise.status==='ready' ? null : score.overall,
        dimensions: 'speakWise' in score && ['ready','review','retest'].includes(score.speakWise.status) ? {} : score.dimensions,
        strengths: score.strengths,
        improvements: score.improvements,
        provider: score.provider,
        ...('cafp' in score && score.cafp ? { cafp: publicCafp(score.cafp) } : {}),
        ...('speakWise' in score ? { speakWise: studentSpeakWise(score.speakWise) } : {}),
      });
    } catch (error) {
      const code = error instanceof SpeakingCreditError ? error.creditCode : 'AI_UNAVAILABLE';
      const failed = await this.prisma.$transaction(async tx => {
        const claim = await tx.recording.updateMany({
          where: { id: recordingId, processingToken, attempt: { score: null } }, data: { status: 'FAILED', error: code },
        });
        if (claim.count) await tx.attempt.update({ where: { id: recording.attempt.id }, data: { status: 'FAILED' } });
        return claim.count > 0;
      });
      if (!failed) return;
      this.realtime.emitToUser(userId, 'score:failed', { recordingId, message: code });
      if (error instanceof SpeakingCreditError) return;
      this.logger.error(`Scoring failed ${recordingId}: ${error instanceof Error ? error.name : 'UnknownError'}`);
      throw error;
    } finally {
      await this.prisma.recording.updateMany({ where: { id: recordingId, processingToken }, data: { processingToken: null, processingLeaseUntil: null } });
    }
  }
}
