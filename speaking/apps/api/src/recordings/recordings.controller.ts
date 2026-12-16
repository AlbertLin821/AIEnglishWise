import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { z } from 'zod';

import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { RecordingsService } from './recordings.service.js';

const uploadMetaSchema = z.object({
  runId: z.string().uuid(),
  durationMs: z.coerce.number().int().nonnegative().max(600000).default(0),
});

@UseGuards(JwtAuthGuard)
@Controller('recordings')
export class RecordingsController {
  constructor(private readonly recordings: RecordingsService) {}

  @Get(':id/audio')
  async audio(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    const audio = await this.recordings.audio(user.id, id);
    return new StreamableFile(audio.buffer, { type: audio.mimeType, length: audio.buffer.length });
  }

  @Post('attempts/:attemptId')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024, files: 1 } }))
  async upload(
    @CurrentUser() user: { id: string },
    @Param('attemptId') attemptId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body(new ZodValidationPipe(uploadMetaSchema)) body: z.infer<typeof uploadMetaSchema>,
  ) {
    return this.recordings.upload(user.id, attemptId, file, body);
  }

  @Get(':id')
  findOne(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.recordings.findOne(user.id, id);
  }

  @Post(':id/retry')
  retry(@CurrentUser() user: { id: string }, @Param('id') id: string) { return this.recordings.retry(user.id, id); }
  @Post(':id/score')
  score(
    @CurrentUser() user: { id: string },
    @Param('id', new ZodValidationPipe(z.string().uuid())) id: string,
    @Body(new ZodValidationPipe(z.object({ requestId: z.string().uuid(), transcriptConfirmed: z.boolean().optional() }).strict()))
    body: { requestId: string; transcriptConfirmed?: boolean },
  ) {
    return this.recordings.requestScore(user.id, id, body.requestId, body.transcriptConfirmed);
  }
}
