import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { SessionsService } from './sessions.service.js';
const start = z.object({ examId: z.string().uuid(), classId: z.string().uuid().optional() }).strict();
const advance = z.object({ itemId: z.string().uuid(), questionIndex: z.number().int().min(0).max(100), skip: z.boolean().default(false) });
@UseGuards(JwtAuthGuard)
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}
  @Get() list(@CurrentUser() user: { id: string }) { return this.sessions.list(user.id); }
  @Post() create(@CurrentUser() user: { id: string }, @Body(new ZodValidationPipe(start)) body: z.infer<typeof start>) { return this.sessions.create(user.id, body.examId, body.classId); }
  @Get('available') available(@CurrentUser() user: { id: string }) { return this.sessions.available(user.id); }
  @Get(':id') get(@CurrentUser() user: { id: string }, @Param('id', ParseUUIDPipe) id: string) { return this.sessions.get(user.id, id); }
  @Post(':id/advance') advance(@CurrentUser() user: { id: string }, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(advance)) body: z.infer<typeof advance>) { return this.sessions.advance(user.id, id, body.itemId, body.questionIndex, body.skip); }
  @Post(':id/submit') submit(@CurrentUser() user: { id: string }, @Param('id', ParseUUIDPipe) id: string) { return this.sessions.submit(user.id, id); }
}
