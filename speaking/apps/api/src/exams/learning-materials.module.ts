import { assignedClass } from '../users/class-access.js';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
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
const material = z.object({ exampleZh: z.string().trim().max(20000), explanations: z.array(z.object({ sentence: z.string().trim().min(1).max(4000), explanation: z.string().trim().min(1).max(4000) }).strict()).max(100), version: z.number().int().min(0), removeAudio: z.boolean().optional() }).strict();
type Actor = { id: string; role: string };
@UseGuards(JwtAuthGuard)
@Controller('learning-materials')
class LearningMaterialsController {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly config: ConfigService) {}
  private async authorise(user: Actor, taskId: string, query: { attemptId?: string; sessionId?: string }, edit = false): Promise<any> {
    const permit = async (ownerId: string, classId: string | null) => user.role === 'ADMIN' || (user.role === 'STUDENT' ? ownerId === user.id : user.role === 'TEACHER' && classId && Boolean(await this.prisma.speakingClass.findFirst({ where: { id: classId, ...assignedClass(user.id) } })));
    const savedMaterial = (value: unknown) => value && typeof value === 'object' && Object.hasOwn(value, 'learningMaterial') ? (value as {learningMaterial: unknown}).learningMaterial : undefined;
    if (!edit && query.sessionId) {
      const session = await this.prisma.examSession.findFirst({ where: { id: query.sessionId, status: 'SUBMITTED', items: { some: { taskId } } }, include: { items: { where: {taskId}, select: {state:true} } } });
      if (!session || !await permit(session.userId, session.classId)) throw new ForbiddenException('Submitted assessment access required');
      return savedMaterial((session.items[0]?.state as {task?: unknown} | null)?.task);
    }
    if (!edit && query.attemptId) {
      const attempt = await this.prisma.attempt.findFirst({ where: { id: query.attemptId, taskId, submittedAt: {not:null} }, select: {userId:true,classId:true,mode:true,sessionId:true,assessmentSnapshot:true} });
      if (!attempt || !await permit(attempt.userId, attempt.classId) || attempt.mode === 'EXAM' && (!attempt.sessionId || !await this.prisma.examSession.findFirst({where:{id:attempt.sessionId,status:'SUBMITTED'}}))) throw new ForbiddenException('Submitted answer access required');
      return savedMaterial(attempt.assessmentSnapshot);
    }
    if (user.role === 'ADMIN' || user.role === 'TEACHER') { await requireTaskEditor(this.prisma, user, taskId); return undefined; }
    throw new ForbiddenException('Submit your assessment before opening examples');
  }
  private safe(row: any, taskId: string) {
    return { taskId, exampleZh: row?.exampleZh ?? '', explanations: row?.explanations ?? [], version: row?.version ?? 0, audioName: row?.audioName ?? null, hasAudio: Boolean(row?.audioKey) };
  }
  @Get(':id') @Header('Cache-Control', 'private, no-store') async get(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodValidationPipe(z.object({ attemptId: z.string().uuid().optional(), sessionId: z.string().uuid().optional() }))) query: { attemptId?: string; sessionId?: string }) {
    const saved = await this.authorise(user, id, query);
    return this.safe(saved === undefined ? await this.prisma.taskLearningMaterial.findUnique({ where: { taskId: id } }) : saved, id);
  }
  @Put(':id') async save(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(material)) body: z.infer<typeof material>) {
    await this.authorise(user, id, {}, true);
    if (!await this.prisma.task.findUnique({ where: { id }, select: { id: true } })) throw new NotFoundException('Question not found');
    const data = { exampleZh: body.exampleZh, explanations: body.explanations, version: body.version + 1, ...(body.removeAudio ? { audioKey: null, audioMime: null, audioName: null } : {}) };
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
}
@Module({ controllers: [LearningMaterialsController] })
export class LearningMaterialsModule {}
