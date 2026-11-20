import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { StorageModule } from '../storage/storage.module.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { requireBankEditor, type BankActor } from './bank-access.js';
import { taskAssetUrls } from './student-task.js';

const metadata = z.object({ name: z.string().trim().min(1).max(120), schoolName: z.string().trim().max(120), folderName: z.string().trim().max(120) }).strict();
const copyInput = metadata.extend({ classId: z.string().uuid().nullable(), requestId: z.string().uuid() }).strict();
function replaceAssets(value: unknown, urls: Map<string, string>): unknown {
  if (typeof value === 'string') return urls.get(value) ?? value;
  if (Array.isArray(value)) return value.map(item => replaceAssets(item, urls));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceAssets(item, urls)]));
  return value;
}
@Injectable()
class BankManagementService {
  constructor(private readonly db: PrismaService, private readonly storage: StorageService) {}
  async update(actor: BankActor, id: string, body: z.infer<typeof metadata>) {
    await requireBankEditor(this.db, actor, id);
    return this.db.exam.update({ where: { id }, data: body });
  }
  async archive(actor: BankActor, id: string) {
    await requireBankEditor(this.db, actor, id);
    return this.db.$transaction(async tx => {
      await tx.exam.update({ where: { id }, data: { archivedAt: new Date() } });
      await tx.examPublication.updateMany({ where: { examId: id, active: true }, data: { active: false } });
      return { archived: true, historyRetained: true };
    });
  }
  async copy(actor: BankActor, id: string, body: z.infer<typeof copyInput>): Promise<import('@prisma/client').Exam> {
    if (actor.role !== 'ADMIN') throw new ForbiddenException('Only administrators can copy assessments');
    const replay = await this.db.exam.findUnique({ where: { copyRequestId: body.requestId } });
    if (replay) {
      if (replay.createdBy !== actor.id || replay.sourceExamId !== id || replay.classId !== body.classId || replay.name !== body.name || replay.folderName !== body.folderName || replay.schoolName !== body.schoolName) throw new ConflictException('Copy request already belongs to different content');
      if (replay.copyState !== 'complete') {
        const claimed = await this.db.exam.updateMany({ where: { id: replay.id, copyState: { not: 'complete' }, copyLeaseUntil: { lt: new Date() } }, data: { copyState: 'recovering', copyLeaseUntil: new Date(Date.now() + 1800000) } });
        if (!claimed.count) throw new ConflictException('Copy is still being prepared; retry the same request');
        const keys = Array.isArray(replay.copyStagedKeys) ? replay.copyStagedKeys.filter((key): key is string => typeof key === 'string' && (key.startsWith(`task-assets/${replay.id}/`) || key.startsWith(`learning-materials/${replay.id}/`))) : [];
        await Promise.all(keys.map(key => this.storage.removeUncommitted(key)));
        await this.db.exam.delete({ where: { id: replay.id } });
        return this.copy(actor, id, body);
      }
      return replay;
    }
    const source = await this.db.exam.findFirst({ where: { id, archivedAt: null }, include: { sections: true, tasks: { include: { hints: true, learningMaterial: true }, orderBy: { order: 'asc' } }, taskAssets: true } });
    if (!source) throw new NotFoundException('Source assessment not found');
    if (body.classId && !await this.db.speakingClass.findFirst({ where: { id: body.classId, deletedAt: null }, select: { id: true } })) throw new BadRequestException('Choose an active target class');
    const targetId = randomUUID(), stagedKeys: string[] = [];
    let reserved = false;
    try {
      await this.db.exam.create({ data: { id: targetId, name: body.name, type: source.type, subtitle: source.subtitle, locale: source.locale, classId: body.classId, schoolName: body.schoolName, folderName: body.folderName, sourceExamId: id, createdBy: actor.id, copyRequestId: body.requestId, archivedAt: new Date(), copyState: 'preparing', copyLeaseUntil: new Date(Date.now() + 1800000), copyStagedKeys: [] } });
      reserved = true;
      const referenced = new Set(source.tasks.flatMap(task => taskAssetUrls(task.content)));
      const urls = new Map<string, string>();
      const assets: Prisma.TaskAssetCreateManyInput[] = [];
      for (const asset of source.taskAssets.filter(asset => referenced.has(`/speaking/api/task-assets/${asset.id}`))) {
        const assetId = randomUUID(), objectKey = `task-assets/${targetId}/${assetId}`;
        stagedKeys.push(objectKey); await this.db.exam.update({ where: { id: targetId, copyState: 'preparing' }, data: { copyStagedKeys: stagedKeys, copyLeaseUntil: new Date(Date.now() + 1800000) } });
        await this.storage.put(objectKey, await this.storage.get(asset.objectKey), asset.mimeType);
        urls.set(`/speaking/api/task-assets/${asset.id}`, `/speaking/api/task-assets/${assetId}`);
        assets.push({ id: assetId, examId: targetId, uploadedBy: actor.id, objectKey, kind: asset.kind, mimeType: asset.mimeType, name: asset.name, sizeBytes: asset.sizeBytes, durationSeconds: asset.durationSeconds, width: asset.width, height: asset.height });
      }
      const sectionIds = new Map(source.sections.map(section => [section.id, randomUUID()]));
      const tasks: Array<{ taskId: string; original: NonNullable<typeof source>['tasks'][number]; content: Prisma.InputJsonValue; audioKey: string | null }> = [];
      for (const task of source.tasks) {
        const taskId = randomUUID(), material = task.learningMaterial;
        let audioKey: string | null = null;
        if (material?.audioKey) {
          audioKey = `learning-materials/${targetId}/${taskId}/${randomUUID()}`;
          stagedKeys.push(audioKey); await this.db.exam.update({ where: { id: targetId, copyState: 'preparing' }, data: { copyStagedKeys: stagedKeys, copyLeaseUntil: new Date(Date.now() + 1800000) } });
          await this.storage.put(audioKey, await this.storage.get(material.audioKey), material.audioMime ?? 'application/octet-stream');
        }
        tasks.push({ taskId, original: task, content: replaceAssets(task.content, urls) as Prisma.InputJsonValue, audioKey });
      }
      return await this.db.$transaction(async tx => {
        if (body.classId && !await tx.speakingClass.findFirst({ where: { id: body.classId, deletedAt: null }, select: { id: true } })) throw new ConflictException('Target class is no longer active');
        if (assets.length) await tx.taskAsset.createMany({ data: assets });
        if (source.sections.length) await tx.examSection.createMany({ data: source.sections.map(section => ({ id: sectionIds.get(section.id)!, examId: targetId, order: section.order, title: section.title })) });
        for (const { taskId, original: task, content, audioKey } of tasks) {
          await tx.task.create({ data: { id: taskId, examId: targetId, sectionId: task.sectionId ? sectionIds.get(task.sectionId) : null, taskType: task.taskType, order: task.order, questionNo: task.questionNo, title: task.title, prompt: task.prompt, subtitle: task.subtitle, content, timing: task.timing as Prisma.InputJsonValue, teacherReference: task.teacherReference ?? Prisma.DbNull, aiSettings: task.aiSettings as Prisma.InputJsonValue, difficulty: task.difficulty, isOfficial: false,
            hints: { create: task.hints.map(hint => ({ level: hint.level, locale: hint.locale, text: hint.text })) },
            ...(task.learningMaterial ? { learningMaterial: { create: { exampleZh: task.learningMaterial.exampleZh, explanations: task.learningMaterial.explanations as Prisma.InputJsonValue, version: 1, audioKey, audioMime: audioKey ? task.learningMaterial.audioMime : null, audioName: audioKey ? task.learningMaterial.audioName : null } } } : {}),
          } });
        }
        return tx.exam.update({ where: { id: targetId, copyState: 'preparing' }, data: { archivedAt: null, copyState: 'complete', copyStagedKeys: Prisma.DbNull, copyLeaseUntil: null } });
      }, { timeout: 60000 });
    } catch (error) {
      if (reserved) {
        const committed = await this.db.exam.findUnique({ where: { id: targetId } });
        if (committed?.copyState === 'complete') return committed;
        if (committed) await this.db.exam.delete({ where: { id: targetId } });
        await Promise.allSettled(stagedKeys.map(key => this.storage.removeUncommitted(key)));
      }
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Copy request is already being processed; retry the same request');
      throw error;
    }
  }
}
@Controller('teaching/exams')
@UseGuards(JwtAuthGuard)
class BankManagementController {
  constructor(private readonly service: BankManagementService) {}
  @Patch(':id') update(@CurrentUser() actor: BankActor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(metadata)) body: z.infer<typeof metadata>) { return this.service.update(actor, id, body); }
  @Delete(':id') archive(@CurrentUser() actor: BankActor, @Param('id', ParseUUIDPipe) id: string) { return this.service.archive(actor, id); }
  @Post(':id/copy') copy(@CurrentUser() actor: BankActor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(copyInput)) body: z.infer<typeof copyInput>) { return this.service.copy(actor, id, body); }
}
@Module({ imports: [StorageModule], controllers: [BankManagementController], providers: [BankManagementService] })
export class BankManagementModule {}
