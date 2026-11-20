import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { DiscussionProvider } from '../ai/discussion-provider.js';
import { DiscussionsService } from './discussions.service.js';

const request = z.object({ requestId: z.string().uuid() }).strict();
const next = request.extend({ studentEndMs: z.coerce.number().int().min(1).max(180000), audioEndMs: z.coerce.number().int().min(1).max(185000) }).strict();
type Actor = { id: string; role?: string };
@Controller('discussions')
@UseGuards(JwtAuthGuard)
export class DiscussionsController {
  constructor(private readonly service: DiscussionsService) {}
  @Get('attempts/:id') forAttempt(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.service.forAttempt(actor, id); }
  @Get(':id') history(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.service.history(actor, id); }
  @Post(':id/opening') opening(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(request)) body: z.infer<typeof request>) { return this.service.opening(actor.id, id, body.requestId); }
  @Post(':id/next')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 20*1024*1024, files: 1, fields: 3 } }))
  next(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(next)) body: z.infer<typeof next>, @UploadedFile() file: Express.Multer.File) { return this.service.next(actor.id, id, body, file); }
  @Post('rounds/:id/backup') backup(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.service.backup(actor.id, id); }
  @Post('rounds/:id/speech') speech(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.service.renderAudio(actor.id, id); }
  @Post('rounds/:id/play') play(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(request)) body: z.infer<typeof request>) { return this.service.play(actor.id, id, body.requestId); }
  @Get('rounds/:id/audio/:role')
  async audio(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('role', new ZodValidationPipe(z.enum(['student', 'examiner']))) role: 'student' | 'examiner', @Res({ passthrough: true }) response: Response) {
    const audio = await this.service.audio(actor, id, role);
    response.set({ 'Content-Type': audio.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(audio.bytes);
  }
}
@Module({ controllers: [DiscussionsController], providers: [DiscussionsService, DiscussionProvider] })
export class DiscussionsModule {}
