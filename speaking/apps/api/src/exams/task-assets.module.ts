import { assignedClass } from '../users/class-access.js';
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, Logger, Module, NotFoundException, Param, ParseUUIDPipe, Post, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { FISH_VOICE_KEYS, fishConfigured, fishSynthesize, fishVoices } from '../ai/fish-tts.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { probeTaskMedia } from './media-probe.js';
import { taskAssetUrls } from './student-task.js';
import { readableBanks, requireBankEditor } from './bank-access.js';

type Actor = { id: string; role: string };
const assetUrl = (id: string) => `/speaking/api/task-assets/${id}`;
export const ttsInput = z.object({
  text: z.string().trim().min(1).max(5000).refine(text => !/[\u3400-\u9fff]/.test(text), 'English text only'),
  name: z.string().trim().max(120).optional(),
  voice: z.enum(FISH_VOICE_KEYS).optional(),
  speed: z.number().min(0.5).max(2).optional(),
});
@UseGuards(JwtAuthGuard)
@Controller('task-assets')
class TaskAssetsController {
  private readonly logger = new Logger('TaskAssets');
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly config: ConfigService) {}
  private admin(user: Actor) { if (user.role !== 'ADMIN') throw new ForbiddenException('Question bank editor required'); }
  private safe(row: { id: string; kind: string; name: string; mimeType: string; sizeBytes: number; durationSeconds: number | null; width: number | null; height: number | null }) {
    const { id, kind, name, mimeType, sizeBytes, durationSeconds, width, height } = row;
    return { id, kind, name, mimeType, sizeBytes, durationSeconds, width, height, url: assetUrl(id) };
  }
  @Get('exam/:examId') async list(@CurrentUser() user: Actor, @Param('examId', ParseUUIDPipe) examId: string) {
    await requireBankEditor(this.prisma, user, examId);
    return (await this.prisma.taskAsset.findMany({ where: { examId, archivedAt: null }, orderBy: { createdAt: 'desc' } })).map(row => this.safe(row));
  }
  @Post('exam/:examId') @UseInterceptors(FileInterceptor('file', { limits: { files: 1, fileSize: 20 * 1024 * 1024 } }))
  async upload(@CurrentUser() user: Actor, @Param('examId', ParseUUIDPipe) examId: string, @UploadedFile() file: Express.Multer.File | undefined) {
    await requireBankEditor(this.prisma, user, examId);
    if (!file?.buffer.length) throw new BadRequestException('Media file required');
    if (!await this.prisma.exam.findUnique({ where: { id: examId }, select: { id: true } })) throw new NotFoundException('Assessment not found');
    const metadata = await probeTaskMedia(file.buffer, file.mimetype, this.config.get<string>('FFPROBE_PATH') || 'ffprobe');
    const id = randomUUID();
    const objectKey = `task-assets/${examId}/${id}`;
    const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const name = (decoded.includes('\uFFFD') ? file.originalname : decoded).replace(/[\u0000-\u001f]/g, '').slice(0, 200);
    await this.storage.put(objectKey, file.buffer, metadata.mimeType);
    return this.safe(await this.prisma.taskAsset.create({ data: { id, examId, uploadedBy: user.id, objectKey, name, sizeBytes: file.size, ...metadata } }));
  }
  private fish() { return { apiKey: this.config.get<string>('FISH_AUDIO_API_KEY'), baseUrl: this.config.get<string>('FISH_AUDIO_BASE_URL'), model: this.config.get<string>('FISH_AUDIO_MODEL'), voiceId: this.config.get<string>('FISH_AUDIO_VOICE_ID') }; }
  @Get('tts/status') ttsStatus() { return { enabled: fishConfigured(this.fish()), voices: FISH_VOICE_KEYS }; }
  @Post('exam/:examId/tts')
  async synthesize(@CurrentUser() user: Actor, @Param('examId', ParseUUIDPipe) examId: string, @Body(new ZodValidationPipe(ttsInput)) body: z.infer<typeof ttsInput>) {
    await requireBankEditor(this.prisma, user, examId);
    if (!await this.prisma.exam.findUnique({ where: { id: examId }, select: { id: true } })) throw new NotFoundException('Assessment not found');
    const audio = await fishSynthesize(this.fish(), { text: body.text, format: 'mp3', voiceId: body.voice ? fishVoices(this.config.get<string>('FISH_AUDIO_VOICES'))[body.voice] : undefined, speed: body.speed });
    const metadata = await probeTaskMedia(audio.bytes, audio.mime, this.config.get<string>('FFPROBE_PATH') || 'ffprobe');
    const id = randomUUID();
    const objectKey = `task-assets/${examId}/${id}`;
    const fallback = body.text.replace(/\s+/g, ' ').slice(0, 40);
    const name = `${(body.name || fallback).replace(/[\u0000-\u001f]/g, '').slice(0, 120)}.mp3`;
    await this.storage.put(objectKey, audio.bytes, metadata.mimeType);
    this.logger.log(`Fish TTS ${audio.model} ${body.voice ?? 'default'}: ${Buffer.byteLength(body.text, 'utf8')} bytes of text for exam ${examId}`);
    return this.safe(await this.prisma.taskAsset.create({ data: { id, examId, uploadedBy: user.id, objectKey, name, sizeBytes: audio.bytes.length, ...metadata } }));
  }
  @Delete(':id') async archive(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const asset = await this.prisma.taskAsset.findUnique({ where: { id }, select: { examId: true } });
    if (!asset) throw new NotFoundException();
    await requireBankEditor(this.prisma, user, asset.examId);
    if (!(await this.prisma.taskAsset.updateMany({ where: { id, archivedAt: null }, data: { archivedAt: new Date() } })).count) throw new NotFoundException();
    return { archived: true, publishedCopiesRetained: true };
  }
  @Get(':id') @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async download(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const asset = await this.prisma.taskAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException();
    if (user.role !== 'ADMIN') {
      const url = assetUrl(id);
      const current = await this.prisma.task.findMany({ where: { examId: asset.examId }, select: { content: true } });
      const bank = await this.prisma.exam.findFirst({ where: { id: asset.examId, archivedAt: null, AND: [readableBanks(user)] }, select: { id: true } });
      let allowed = Boolean(bank) && current.some(task => taskAssetUrls(task.content).includes(url));
      if (!allowed) {
        const attempts = await this.prisma.attempt.findMany({ where: { task: { examId: asset.examId }, ...(user.role === 'TEACHER' ? { classId: { in: (await this.prisma.speakingClass.findMany({ where: { ...assignedClass(user.id) }, select: { id: true } })).map(row => row.id) } } : { userId: user.id }) }, select: { assessmentSnapshot: true } });
        allowed = attempts.some(attempt => taskAssetUrls((attempt.assessmentSnapshot as { content?: unknown } | null)?.content).includes(url));
      }
      if (!allowed) {
        const sessions = await this.prisma.examSession.findMany({ where: { examId: asset.examId, ...(user.role === 'TEACHER' ? { classId: { in: (await this.prisma.speakingClass.findMany({ where: { ...assignedClass(user.id) }, select: { id: true } })).map(row => row.id) } } : { userId: user.id }) }, select: { items: { select: { state: true } } } });
        allowed = sessions.some(session => session.items.some(item => taskAssetUrls((item.state as { task?: { content?: unknown } } | null)?.task?.content).includes(url)));
      }
      if (!allowed) throw new NotFoundException();
    }
    const bytes = await this.storage.get(asset.objectKey);
    return new StreamableFile(bytes, { type: asset.mimeType, length: bytes.length });
  }
}
@Module({ controllers: [TaskAssetsController] })
export class TaskAssetsModule {}
