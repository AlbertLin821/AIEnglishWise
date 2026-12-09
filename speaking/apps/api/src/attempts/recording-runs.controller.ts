import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { RecordingRunsService } from './recording-runs.service.js';

const reserve = z.object({ id: z.string().uuid(), taskId: z.string().uuid(), questionIndex: z.number().int().min(0).max(100), mode: z.enum(['EXAM', 'PRACTICE']), sessionId: z.string().uuid().optional(), practiceActivityId: z.string().uuid().optional(), notes: z.string().max(4000).optional() }).strict();
const event = z.object({ id: z.string().uuid(), kind: z.enum(['START', 'STOP', 'DEVICE', 'CANCEL', 'ROLE', 'SUSPEND', 'RESUME']), role: z.enum(['STUDENT', 'EXAMINER', 'WAITING']).optional(), durationMs: z.number().int().min(0).max(600000).optional(), signalPeak: z.number().min(0).max(1).optional(), evidence: z.enum(['track-ended', 'recorder-error', 'permission-revoked', 'unknown']).optional(), version: z.number().int().min(0).optional() }).strict();
const uuid = z.string().uuid();
@UseGuards(JwtAuthGuard)
@Controller('recording-runs')
export class RecordingRunsController {
  constructor(private readonly runs: RecordingRunsService) {}
  @Get('review') reviews(@CurrentUser() user: { id: string }) { return this.runs.reviews(user.id); }
  @Post(':id/review') review(@CurrentUser() user: { id: string }, @Param('id', new ZodValidationPipe(uuid)) id: string, @Body(new ZodValidationPipe(z.object({ refund: z.boolean(), reason: z.string().trim().min(4).max(500) }).strict())) body: { refund: boolean; reason: string }) { return this.runs.review(user.id, id, body.refund, body.reason); }
  @Get('tasks/:id/quota') quota(@CurrentUser() user: { id: string }, @Param('id', new ZodValidationPipe(uuid)) id: string, @Query(new ZodValidationPipe(z.object({ questionIndex: z.coerce.number().int().min(0).max(100).default(0), mode: z.enum(['PRACTICE', 'EXAM']).default('PRACTICE'), sessionId: uuid.optional() }))) query: { questionIndex: number; mode: 'PRACTICE' | 'EXAM'; sessionId?: string }) { return this.runs.availability(user.id, id, query.questionIndex, query.mode, query.sessionId); }
  @Post() reserve(@CurrentUser() user: { id: string }, @Body(new ZodValidationPipe(reserve)) body: z.infer<typeof reserve>) { return this.runs.reserve(user.id, body); }
  @Get(':id') get(@CurrentUser() user: { id: string }, @Param('id', new ZodValidationPipe(uuid)) id: string) { return this.runs.get(user.id, id); }
  @Post(':id/events') event(@CurrentUser() user: { id: string }, @Param('id', new ZodValidationPipe(uuid)) id: string, @Body(new ZodValidationPipe(event)) body: z.infer<typeof event>) { return this.runs.event(user.id, id, body); }
  @Patch('tasks/:id/limit') limit(@CurrentUser() user: { id: string }, @Param('id', new ZodValidationPipe(uuid)) id: string, @Body(new ZodValidationPipe(z.object({ recordingLimit: z.number().int().min(1).max(20) }).strict())) body: { recordingLimit: number }) { return this.runs.setLimit(user.id, id, body.recordingLimit); }
}
