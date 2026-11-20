import { Controller, ForbiddenException, Get, Header, NotFoundException, Param, Request, StreamableFile, UseGuards } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { ensureExamManageAccess } from '../auth/access';
import { JwtAuthGuard } from '../auth/guards';

@Controller('api/uploads/questions')
@UseGuards(JwtAuthGuard)
export class QuestionImageController {
  constructor(private readonly db: PrismaService) {}
  @Get(':fileName')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async get(@Param('fileName') fileName: string, @Request() request: any) {
    if (!/^[A-Za-z0-9-]+\.(?:png|jpe?g|webp|gif)$/i.test(fileName)) throw new NotFoundException();
    const actor = request.user;
    let allowed = actor.role === 'admin';
    if (!allowed && actor.role === 'teacher') {
      const upload = await this.db.questionImageAsset.findUnique({ where: { fileName } });
      if (upload?.examId && upload.uploadedBy === actor.id) {
        try { await ensureExamManageAccess(this.db, actor, upload.examId); allowed = true; } catch { /* Reassigned classes no longer grant upload preview access. */ }
      }
      if (!allowed) allowed = Boolean(await this.db.question.findFirst({ where: { OR: [{ imageUrl: { endsWith: '/api/uploads/questions/' + fileName } }, { contentHtml: { contains: '/api/uploads/questions/' + fileName } }], exam: { examClasses: { some: { class: { teachers: { some: { teacherId: actor.id } } } } } } }, select: { id: true } }));
    }
    if (!allowed && actor.role === 'student') allowed = Boolean(await this.db.question.findFirst({ where: { OR: [{ imageUrl: { endsWith: '/api/uploads/questions/' + fileName } }, { contentHtml: { contains: '/api/uploads/questions/' + fileName } }], exam: { deletedAt: null, status: 'published', examClasses: { some: { class: { deletedAt: null, students: { some: { studentId: actor.id, removedAt: null } } } } } } }, select: { id: true } }));
    if (!allowed) {
      const pattern = '%' + fileName + '%';
      const rows = actor.role === 'student'
        ? await this.db.$queryRaw<Array<{ content: unknown }>>`SELECT d.content FROM exam_session_definitions d JOIN exam_sessions s ON s.id=d.session_id WHERE s.student_id=${actor.id} AND d.content::text LIKE ${pattern} LIMIT 500`
        : actor.role === 'teacher'
          ? await this.db.$queryRaw<Array<{ content: unknown }>>`SELECT d.content FROM exam_session_definitions d JOIN exam_sessions s ON s.id=d.session_id JOIN teacher_classes tc ON tc.class_id=s.class_id WHERE tc.teacher_id=${actor.id} AND d.content::text LIKE ${pattern} LIMIT 500`
          : [];
      allowed = rows.some(row => JSON.stringify(row.content).includes('/api/uploads/questions/' + fileName));
    }
    if (!allowed) throw new NotFoundException();
    let bytes: Buffer;
    try { bytes = await readFile(join(process.cwd(), 'uploads', 'questions', fileName)); } catch { throw new NotFoundException(); }
    const extension = fileName.split('.').at(-1)!.toLowerCase();
    const type = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' } as Record<string, string>)[extension];
    return new StreamableFile(bytes, { type, length: bytes.length });
  }
}
