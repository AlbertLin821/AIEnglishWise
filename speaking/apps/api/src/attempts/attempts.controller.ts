import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';

import { z } from 'zod';

import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { AttemptsService } from './attempts.service.js';

const createAttemptSchema = z.object({
  taskId: z.string().uuid(),
  mode: z.enum(['EXAM', 'PRACTICE']).default('PRACTICE'),
  notes: z.string().max(4000).optional(),
  questionIndex: z.number().int().min(0).max(100).default(0),
  sessionId: z.string().uuid().optional(),
});

const listAttemptsSchema = z.object({
  take: z.coerce.number().int().min(1).max(50).default(20),
  skip: z.coerce.number().int().min(0).max(100000).default(0),
});
const portfolioSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  mode: z.enum(['all', 'practice', 'assessment']).optional(), examId: z.string().uuid().optional(), classId: z.string().uuid().optional(), userId: z.string().uuid().optional(),
}).strict();

@UseGuards(JwtAuthGuard)
@Controller('attempts')
export class AttemptsController {
  constructor(private readonly attempts: AttemptsService) {}

  @Get()
  list(
    @CurrentUser() user: { id: string },
    @Query(new ZodValidationPipe(listAttemptsSchema)) query: z.infer<typeof listAttemptsSchema>,
  ) {
    return this.attempts.list(user.id, query.take, query.skip);
  }

  @Post()
  create(
    @CurrentUser() user: { id: string },
    @Body(new ZodValidationPipe(createAttemptSchema)) body: z.infer<typeof createAttemptSchema>,
  ) {
    return this.attempts.create(user.id, body);
  }

  @Get('statistics')
  statistics(@CurrentUser() user: { id: string }, @Query(new ZodValidationPipe(z.object({ rubric: z.enum(['auto', 'cafp', 'legacy','speakwise','match']).default('auto') }))) query: { rubric: 'auto' | 'cafp' | 'legacy' | 'speakwise' | 'match' }) { return this.attempts.statistics(user.id, query.rubric); }

  @Get('portfolio')
  portfolio(@CurrentUser() user: { id: string; role: string; locale?: string }, @Query(new ZodValidationPipe(portfolioSchema)) query: z.infer<typeof portfolioSchema>) { return this.attempts.portfolio(user, query); }

  @Get(':id')
  findOne(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.attempts.findOne(user.id, id);
  }
}
