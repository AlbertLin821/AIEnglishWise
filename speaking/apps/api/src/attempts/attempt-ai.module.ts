import { requirePracticeWindow } from '../exams/bank-access.js';
import { assignedClass } from '../users/class-access.js';
import { prepareSpeakingCharge, spendSpeakingCredit } from '../ai/speaking-credits.js';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import type { AiGateway } from '@speakingwise/ai';
import { speakWiseFromDetails } from '@speakingwise/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { readTeachingAiSettings } from '../ai/teaching-settings.js';
import { PracticeScaffoldsModule, PracticeScaffoldsService } from '../exams/practice-scaffolds.module.js';
import { publicCafp, studentSpeakWise } from '../common/public-score.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { assertClassOpen } from '../identity/class-platform.js';

type Actor = { id: string; role?: string };
const request = z.object({ requestId: z.string().uuid(), kind: z.enum(['advice', 'score']) }).strict();
const half = z.number().min(1).max(5).refine(value => Number.isInteger(value*2));
const band = z.number().int().min(0).max(5);
const review = z.object({ requestId: z.string().uuid(), reason: z.string().trim().min(4).max(4000), dimensions: z.object({ complexity: half, accuracy: half, fluency: half, pragmaticsCohesion: half }).strict().or(z.object({ A:band,B:band,C:band,D:band }).strict()) }).strict();
@Injectable()
export class AttemptAiService {
  constructor(private readonly db: PrismaService, @Inject('AI_GATEWAY') private readonly ai: AiGateway, private readonly scaffolds?: PracticeScaffoldsService) {}
  /** A practice set's pre-test gives no AI advice. */
  private async preTest(attempt: { mode: string; taskId: string }) {
    return attempt.mode === 'PRACTICE' && Boolean(await this.scaffolds?.isPreTest(attempt.taskId));
  }
  private async access(actor: Actor, id: string) {
    const attempt = await this.db.attempt.findUnique({ where: { id }, include: { recordings: { include: { transcript: true } }, score: true } });
    if (!attempt) throw new NotFoundException();
    if (actor.id !== attempt.userId && actor.role !== 'ADMIN') {
      if (actor.role !== 'TEACHER' || !attempt.classId || !await this.db.speakingClass.findFirst({ where: { id: attempt.classId, ...assignedClass(actor.id) } })) throw new NotFoundException();
    }
    return attempt;
  }
  async history(actor: Actor, id: string) {
    const attempt = await this.access(actor, id);
    const settings = readTeachingAiSettings((attempt.assessmentSnapshot as { aiSettings?: unknown } | null)?.aiSettings);
    const rows = await this.db.speakingAiRequest.findMany({ where: { attemptId: id }, orderBy: { createdAt: 'asc' } });
    const activityId = attempt.sessionId ?? attempt.practiceActivityId;
    const activity = activityId ? await this.db.examSession.findUnique({ where: { id: activityId }, select: { status: true } }) : null;
    const scope = attempt.sessionId ? { attempt: { sessionId: attempt.sessionId } }
      : attempt.practiceActivityId ? { attempt: { practiceActivityId: attempt.practiceActivityId } } : { attemptId: id };
    const adviceUsed = await this.db.speakingAiRequest.count({ where: { ...scope, kind: 'advice', OR: [{ status: 'complete' }, { leaseUntil: { gt: new Date() } }] } });
    const legacyUsed = attempt.score || attempt.recordings.some(row => row.scoreRequestedAt && row.status !== 'FAILED') ? 1 : 0;
    const used = (kind: string) => rows.filter(row => row.kind === kind && (row.status === 'complete' || row.leaseUntil && row.leaseUntil > new Date())).length;
    const result = speakWiseFromDetails(attempt.score?.details);
    const blocked = attempt.mode === 'EXAM' || (attempt.assessmentSnapshot as {rubricVersion?:string} | null)?.rubricVersion === 'speakwise-v3';
    return { speakWise:actor.id === attempt.userId ? studentSpeakWise(result) : result, wholePaper: Boolean(activityId), closed: activity?.status === 'SUBMITTED' || activity?.status === 'EXPIRED', limits: { advice: blocked || await this.preTest(attempt) ? 0 : settings.adviceLimit, score: settings.scoreLimit }, used: { advice: adviceUsed, score: legacyUsed+used('score') }, requests: rows.map(({ leaseUntil: _lease, ...row }) => row), reviews: actor.id === attempt.userId && result?.status === 'ready' ? [] : await this.db.speakingScoreReview.findMany({ where: { attemptId: id }, orderBy: { createdAt: 'asc' }, include: { reviewer: { select: { name: true } } } }) };
  }
  async generate(actor: Actor, id: string, body: z.infer<typeof request>) {
    const attempt = await this.access(actor, id);
    if (attempt.userId !== actor.id) throw new ForbiddenException('Only the student can request practice feedback');
    if (attempt.mode !== 'PRACTICE' || attempt.sessionId || (attempt.assessmentSnapshot as {rubricVersion?:string} | null)?.rubricVersion === 'speakwise-v3')
      throw new BadRequestException('No separate AI advice is available for this submission');
    await requirePracticeWindow(this.db,actor.id,attempt.taskId);
    await assertClassOpen(this.db, attempt.classId);
    if (attempt.practiceActivityId && body.kind !== 'advice') throw new BadRequestException('Additional advice and scoring apply to practice only');
    if (body.kind === 'advice' && await this.preTest(attempt)) throw new BadRequestException('The pre-test gives no AI advice');
    const recording = attempt.recordings.find(row => row.transcript?.text.trim() && row.transcript.provider !== 'synthetic' && !['BLANK','TOO_SHORT','NO_VALID_ANSWER'].includes(row.error ?? ''));
    if (!recording?.transcript) throw new BadRequestException('A valid transcribed answer is required');
    const snapshot = attempt.assessmentSnapshot as { taskType?: string; content?: unknown; teacherReference?: unknown; feedbackLocale?: string; aiSettings?: unknown } | null;
    const settings = readTeachingAiSettings(snapshot?.aiSettings), limit = body.kind === 'advice' ? settings.adviceLimit : settings.scoreLimit;
    const scope = attempt.sessionId ? { attempt: { sessionId: attempt.sessionId } }
      : attempt.practiceActivityId ? { attempt: { practiceActivityId: attempt.practiceActivityId } } : { attemptId: id };
    const activityId = attempt.sessionId ?? attempt.practiceActivityId;
    const claimed = await this.db.$transaction(async tx => {
      if (activityId) {
        await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id=${activityId}::uuid FOR UPDATE`;
      } else await tx.$queryRaw`SELECT id FROM attempts WHERE id=${id}::uuid FOR UPDATE`;
      const existing = await tx.speakingAiRequest.findUnique({ where: { id: body.requestId } });
      if (existing && (existing.attemptId !== id || existing.kind !== body.kind)) throw new ConflictException('Request belongs to different content');
      if (existing?.status === 'complete') return { row: existing, cached: true, ordinal: 0, hold: null };
      if (activityId && !await tx.examSession.count({ where: { id: activityId, status: 'IN_PROGRESS', OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } })) throw new BadRequestException('This activity has ended');
      if (existing?.leaseUntil && existing.leaseUntil > new Date()) throw new ConflictException('Request is processing');
      const legacy = body.kind === 'score' && (await tx.score.count({ where: { attemptId: id } }) > 0 || await tx.recording.count({ where: { attemptId: id, scoreRequestedAt: { not: null }, status: { not: 'FAILED' } } }) > 0) ? 1 : 0;
      const used = legacy + await tx.speakingAiRequest.count({ where: { ...scope, kind: body.kind, id: { not: body.requestId }, OR: [{ status: 'complete' }, { leaseUntil: { gt: new Date() } }] } });
      if (used >= limit) throw new ForbiddenException({ code: 'AI_QUOTA_EXHAUSTED', message: 'This feedback allowance is exhausted' });
      const data = { status: 'pending', leaseUntil: new Date(Date.now()+180000), errorCode: null };
      const row = existing ? await tx.speakingAiRequest.update({ where: { id: existing.id }, data }) : await tx.speakingAiRequest.create({ data: { id: body.requestId, attemptId: id, kind: body.kind, limitSnapshot: limit, ...data } });
      const hold = await prepareSpeakingCharge(tx, id);
      return { row, cached: false, ordinal: used, hold };
    });
    if (claimed.cached) return claimed.row;
    try {
      if (this.ai.name === 'synthetic') throw new Error('AI_UNAVAILABLE');
      const instruction = body.kind === 'advice' ? [settings.advicePrompt, settings.advicePlan[claimed.ordinal] ?? ''].filter(Boolean).join('\n') : settings.scorePrompt;
      const locale = snapshot?.feedbackLocale === 'EN' ? 'en' : snapshot?.feedbackLocale === 'VI' ? 'vi' : 'zh-TW';
      const result = await this.ai.score({ transcript: recording.transcript.text, taskType: snapshot?.taskType ?? 'UNKNOWN', prompt: JSON.stringify({ question: attempt.promptSnapshot, material: snapshot?.content, gradingReference: snapshot?.teacherReference, teacherFeedbackFocus: instruction }), locale });
      if (result.provider === 'synthetic' || !result.cafp) throw new Error('AI_UNAVAILABLE');
      const cafp = publicCafp(result.cafp) as Record<string, unknown>;
      const output = body.kind === 'advice' ? { revisions: cafp.revisions, revisionException: cafp.revisionException, overallEvaluation: cafp.overallEvaluation } : cafp;
      await this.db.$transaction(async tx => {
        const committed = await tx.speakingAiRequest.updateMany({ where: { id: body.requestId, status: 'pending', AND: [{ leaseUntil: claimed.row.leaseUntil }, { leaseUntil: { gt: new Date() } }] }, data: { status: 'complete', leaseUntil: null, resultJson: { assessment: output, model: result.model, promptVersion: result.promptVersion, provider: result.provider, kind: body.kind } as Prisma.InputJsonValue } });
        if (!committed.count) throw new ConflictException('Request lease changed; reload the saved result');
        if (claimed.hold) await spendSpeakingCredit(tx, claimed.hold);
      });
      return this.db.speakingAiRequest.findUniqueOrThrow({ where: { id: body.requestId } });
    } catch {
      const saved = await this.db.speakingAiRequest.findUnique({ where: { id: body.requestId } });
      if (saved?.status === 'complete') return saved;
      await this.db.speakingAiRequest.updateMany({ where: { id: body.requestId, status: 'pending', leaseUntil: claimed.row.leaseUntil }, data: { status: 'failed', leaseUntil: null, errorCode: 'AI_UNAVAILABLE' } });
      throw new ServiceUnavailableException({ code: 'AI_UNAVAILABLE', message: 'Feedback unavailable. This failed request does not consume the allowance. Retry the same request.' });
    }
  }
  async review(actor: Actor, id: string, body: z.infer<typeof review>) {
    if (!['ADMIN','TEACHER'].includes(actor.role ?? '')) throw new ForbiddenException();
    const attempt = await this.access(actor, id);
    if (!attempt.score) throw new BadRequestException('An AI score is required before teacher review');
    const result = speakWiseFromDetails(attempt.score.details);
    const efl = 'A' in body.dimensions;
    if (Boolean(result) !== efl || (result && [1,6].includes(result.kind))) throw new BadRequestException('Review rubric mismatch');
    const scores: Record<string,number> = body.dimensions;
    const existing = await this.db.speakingScoreReview.findUnique({ where: { requestId: body.requestId } });
    if (existing) {
      if (existing.attemptId !== id || existing.reviewerId !== actor.id || existing.reason !== body.reason || Object.keys(scores).some(key => (existing.dimensions as Record<string,number>)[key] !== scores[key])) throw new ConflictException('Review request content changed');
      return existing;
    }
    const total = Object.values(scores).reduce((sum,value) => sum+value, 0);
    const scoreId = attempt.score.id;
    return this.db.$transaction(async tx => {
      const reviewed = await tx.speakingScoreReview.create({data:{
        attemptId: id, reviewerId: actor.id, requestId: body.requestId, scoreId,
        dimensions: body.dimensions, overall: efl ? total : Math.round(total / 2) / 2, reason: body.reason,
      }});
      // A teacher can validate an otherwise unscorable independent pre-test.
      // Never replace a baseline, including one established during this review.
      if (result?.status === 'review' && efl) {
        await tx.speakingBaseline.createMany({
          data:{userId:attempt.userId,attemptId:id,scores:body.dimensions},skipDuplicates:true,
        });
      }
      return reviewed;
    });
  }
}
@Controller('attempt-ai') @UseGuards(JwtAuthGuard)
class AttemptAiController {
  constructor(private readonly service: AttemptAiService) {}
  @Get(':id') history(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.service.history(actor,id); }
  @Post(':id') generate(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(request)) body: z.infer<typeof request>) { return this.service.generate(actor,id,body); }
  @Post(':id/reviews') review(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(review)) body: z.infer<typeof review>) { return this.service.review(actor,id,body); }
}
@Module({ imports: [PracticeScaffoldsModule], controllers: [AttemptAiController], providers: [AttemptAiService] })
export class AttemptAiModule {}
