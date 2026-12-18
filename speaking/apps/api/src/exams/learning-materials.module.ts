import { assignedClass } from '../users/class-access.js';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, Inject, Module, ServiceUnavailableException, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { probeTaskMedia } from './media-probe.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { requireTaskEditor } from './bank-access.js';
import type { AiGateway } from '@speakingwise/ai';
import { compareShadowing, speakWiseFromDetails } from '@speakingwise/shared';
const material = z.object({ exampleZh: z.string().trim().max(20000), explanations: z.array(z.object({ sentence: z.string().trim().min(1).max(4000), explanation: z.string().trim().max(4000), audioId: z.string().uuid().nullable().optional() }).strict()).max(100), version: z.number().int().min(0), removeAudio: z.boolean().optional() }).strict();
type Actor = { id: string; role: string };
type SentenceAudio = { id: string; key: string; mime: string; name: string };
type StoredRow = { sentence: string; explanation: string; audio?: SentenceAudio };
const accessQuery = z.object({ attemptId: z.string().uuid().optional(), sessionId: z.string().uuid().optional() });
const rowsOf = (row: any): StoredRow[] => Array.isArray(row?.explanations) ? row.explanations : [];
const cleanName = (name: string) => { const decoded = Buffer.from(name, 'latin1').toString('utf8'); return (decoded.includes('\uFFFD') ? name : decoded).replace(/[\u0000-\u001f]/g, '').slice(0, 200); };
@UseGuards(JwtAuthGuard)
@Controller('learning-materials')
export class LearningMaterialsController {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly config: ConfigService, @Inject('AI_GATEWAY') private readonly ai: AiGateway) {}
  private async authorise(user: Actor, taskId: string, query: { attemptId?: string; sessionId?: string }, edit = false): Promise<any> {
    const permit = async (ownerId: string, classId: string | null) => user.role === 'ADMIN' || (user.role === 'STUDENT' ? ownerId === user.id : user.role === 'TEACHER' && classId && Boolean(await this.prisma.speakingClass.findFirst({ where: { id: classId, ...assignedClass(user.id) } })));
    const savedMaterial = (value: unknown) => value && typeof value === 'object' && Object.hasOwn(value, 'learningMaterial') ? (value as {learningMaterial: unknown}).learningMaterial : undefined;
    if (!edit && query.sessionId) {
      const session = await this.prisma.examSession.findFirst({ where: { id: query.sessionId, mode:'EXAM', status: 'SUBMITTED', items: { some: { taskId } } }, include: { items: { where: {taskId}, select: {state:true} } } });
      if (!session || !await permit(session.userId, session.classId)) throw new ForbiddenException('Submitted assessment access required');
      return savedMaterial((session.items[0]?.state as {task?: unknown} | null)?.task);
    }
    if (!edit && query.attemptId) {
      const attempt = await this.prisma.attempt.findFirst({ where: { id: query.attemptId, taskId, submittedAt: {not:null} }, select: {userId:true,classId:true,mode:true,sessionId:true,assessmentSnapshot:true,score:{select:{details:true}}} });
      if (!attempt || !await permit(attempt.userId, attempt.classId) || attempt.mode === 'EXAM' && (!attempt.sessionId || !await this.prisma.examSession.findFirst({where:{id:attempt.sessionId,status:'SUBMITTED'}}))) throw new ForbiddenException('Submitted answer access required');
      const snapshot = attempt.assessmentSnapshot as {rubricVersion?:string} | null;
      if (user.role === 'STUDENT' && attempt.mode === 'PRACTICE' && snapshot?.rubricVersion === 'speakwise-v3') {
        const result = speakWiseFromDetails(attempt.score?.details);
        if (!result || result.practice_only || !['scored','independent','matched'].includes(result.status))
          throw new ForbiddenException('Finish the guided practice before opening examples');
      }
      return savedMaterial(attempt.assessmentSnapshot);
    }
    if (user.role === 'ADMIN' || user.role === 'TEACHER') { await requireTaskEditor(this.prisma, user, taskId); return undefined; }
    throw new ForbiddenException('Submit your assessment before opening examples');
  }
  private safe(row: any, taskId: string) {
    return { taskId, exampleZh: row?.exampleZh ?? '', explanations: rowsOf(row).map(item => ({ sentence: item.sentence, explanation: item.explanation ?? '', audioId: item.audio?.id ?? null })), version: row?.version ?? 0, audioName: row?.audioName ?? null, hasAudio: Boolean(row?.audioKey) };
  }
  @Get(':id') @Header('Cache-Control', 'private, no-store') async get(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodValidationPipe(z.object({ attemptId: z.string().uuid().optional(), sessionId: z.string().uuid().optional() }))) query: { attemptId?: string; sessionId?: string }) {
    const saved = await this.authorise(user, id, query);
    return this.safe(saved === undefined ? await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } }) : saved, id);
  }
  @Put(':id') async save(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(material)) body: z.infer<typeof material>) {
    await this.authorise(user, id, {}, true);
    if (!await this.prisma.task.findUnique({ where: { id }, select: { id: true } })) throw new NotFoundException('Question not found');
    const previous = new Map(rowsOf(await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } })).flatMap(row => row.audio ? [[row.audio.id, row.audio] as const] : []));
    const explanations = body.explanations.map(({ audioId, ...row }) => ({ ...row, ...(audioId && previous.has(audioId) ? { audio: previous.get(audioId) } : {}) }));
    const data = { exampleZh: body.exampleZh, explanations: explanations as unknown as object[], version: body.version + 1, ...(body.removeAudio ? { audioKey: null, audioMime: null, audioName: null } : {}) };
    try {
      if (!body.version) return this.safe(await this.prisma.taskLearningMaterial.create({ data: { taskId: id, ...data } }), id);
      const updated = await this.prisma.taskLearningMaterial.updateMany({ where: { taskId: id, version: body.version }, data });
      if (!updated.count) throw new ConflictException('Material changed; reload before editing');
      return this.safe(await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } }), id);
    } catch (error) { if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Material changed; reload before editing'); throw error; }
  }
  @Post(':id/audio') @UseInterceptors(FileInterceptor('file', { limits: { files: 1, fileSize: 20 * 1024 * 1024 } }))
  async upload(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined, @Body(new ZodValidationPipe(z.object({ version: z.coerce.number().int().min(0) }))) body: { version: number }) {
    await this.authorise(user, id, {}, true);
    if (!file?.buffer.length) throw new BadRequestException('Audio file required');
    const b = file.buffer;
    const verified = await probeTaskMedia(b, file.mimetype, this.config.get<string>('FFPROBE_PATH') || 'ffprobe');
    if (verified.kind !== 'audio') throw new BadRequestException('A valid example audio file is required');
    const mime = verified.mimeType;
    if (!await this.prisma.task.findUnique({ where: { id }, select: { id: true } })) throw new NotFoundException();
    const key = `learning-materials/${id}/${randomUUID()}`;
    const decodedName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const audioName = (decodedName.includes('\uFFFD') ? file.originalname : decodedName).replace(/[\u0000-\u001f]/g, '').slice(0, 200);
    const data = { audioKey: key, audioMime: mime, audioName, version: body.version + 1 };
    try {
      await this.storage.put(key, b, mime);
      if (!body.version) return this.safe(await this.prisma.taskLearningMaterial.create({ data: { taskId: id, ...data } }), id);
      if (!(await this.prisma.taskLearningMaterial.updateMany({ where: { taskId: id, version: body.version }, data })).count) throw new ConflictException('Material changed; reload before uploading');
      return this.safe(await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } }), id);
    } catch (error) {
      const committed = await this.prisma.taskLearningMaterial.findUnique({where:{taskId:id}});
      if (committed?.audioKey === key) return this.safe(committed,id);
      await this.storage.removeUncommitted(key).catch(()=>undefined);
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Material changed; reload before uploading'); throw error;
    }
  }
  @Get(':id/audio') @Header('Cache-Control', 'private, no-store') async audio(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodValidationPipe(z.object({ attemptId: z.string().uuid().optional(), sessionId: z.string().uuid().optional() }))) query: { attemptId?: string; sessionId?: string }) {
    const saved = await this.authorise(user, id, query);
    const row = saved === undefined ? await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } }) : saved;
    if (!row?.audioKey) throw new NotFoundException('No example audio');
    const bytes = await this.storage.get(row.audioKey);
    return new StreamableFile(bytes, { type: row.audioMime!, length: bytes.length });
  }
  /** Teacher uploads the model audio for one saved sentence. */
  @Post(':id/sentences/:index/audio') @UseInterceptors(FileInterceptor('file', { limits: { files: 1, fileSize: 20 * 1024 * 1024 } }))
  async uploadSentence(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('index') rawIndex: string, @UploadedFile() file: Express.Multer.File | undefined, @Body(new ZodValidationPipe(z.object({ version: z.coerce.number().int().min(1) }))) body: { version: number }) {
    await this.authorise(user, id, {}, true);
    const index = Number(rawIndex);
    if (!file?.buffer.length) throw new BadRequestException('Audio file required');
    const verified = await probeTaskMedia(file.buffer, file.mimetype, this.config.get<string>('FFPROBE_PATH') || 'ffprobe');
    if (verified.kind !== 'audio') throw new BadRequestException('A valid sentence audio file is required');
    const current = await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } });
    const rows = rowsOf(current);
    if (!Number.isInteger(index) || !rows[index]) throw new BadRequestException('Save the sentence before adding audio');
    if (current!.version !== body.version) throw new ConflictException('Material changed; reload before uploading');
    const audio: SentenceAudio = { id: randomUUID(), key: `learning-materials/${id}/sentences/${randomUUID()}`, mime: verified.mimeType, name: cleanName(file.originalname) };
    await this.storage.put(audio.key, file.buffer, audio.mime);
    const explanations = rows.map((row, i) => i === index ? { ...row, audio } : row);
    const updated = await this.prisma.taskLearningMaterial.updateMany({ where: { taskId: id, version: body.version }, data: { explanations: explanations as unknown as object[], version: body.version + 1 } });
    if (!updated.count) { await this.storage.removeUncommitted(audio.key).catch(() => undefined); throw new ConflictException('Material changed; reload before uploading'); }
    return this.safe(await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } }), id);
  }
  @Get(':id/sentence-audio/:audioId') @Header('Cache-Control', 'private, no-store')
  async sentenceAudio(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('audioId', ParseUUIDPipe) audioId: string, @Query(new ZodValidationPipe(accessQuery)) query: z.infer<typeof accessQuery>) {
    const saved = await this.authorise(user, id, query);
    const row = saved === undefined ? await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } }) : saved;
    const audio = rowsOf(row).find(item => item.audio?.id === audioId)?.audio;
    if (!audio) throw new NotFoundException('No sentence audio');
    const bytes = await this.storage.get(audio.key);
    return new StreamableFile(bytes, { type: audio.mime, length: bytes.length });
  }
  /** Student repeats one model sentence. The recording is transcribed, compared and discarded. */
  @Post(':id/shadow') @UseInterceptors(FileInterceptor('file', { limits: { files: 1, fileSize: 3 * 1024 * 1024 } }))
  async shadow(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined, @Body(new ZodValidationPipe(accessQuery.extend({ index: z.coerce.number().int().min(0).max(99) }))) body: z.infer<typeof accessQuery> & { index: number }) {
    const saved = await this.authorise(user, id, { attemptId: body.attemptId, sessionId: body.sessionId });
    const row = saved === undefined ? await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } }) : saved;
    const sentence = rowsOf(row)[body.index]?.sentence;
    if (!sentence) throw new NotFoundException('Sentence not found');
    if (!file?.buffer.length) throw new BadRequestException('Recording required');
    const verified = await probeTaskMedia(file.buffer, file.mimetype, this.config.get<string>('FFPROBE_PATH') || 'ffprobe');
    if (verified.kind !== 'audio') throw new BadRequestException('A valid recording is required');
    let transcript;
    try { transcript = await this.ai.transcribe({ audio: file.buffer, mimeType: verified.mimeType, locale: 'en' }); }
    catch { throw new ServiceUnavailableException({ code: 'SHADOW_UNAVAILABLE', message: 'Speech recognition is unavailable; try again later' }); }
    if (transcript.provider === 'synthetic') throw new ServiceUnavailableException({ code: 'SHADOW_UNAVAILABLE', message: 'Speech recognition is not configured' });
    return { transcript: transcript.text, ...compareShadowing(sentence, transcript.text) };
  }
}
@Module({ controllers: [LearningMaterialsController] })
export class LearningMaterialsModule {}
