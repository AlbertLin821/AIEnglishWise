import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { TeacherActor } from './access';

export async function teacherSessionWhere(db: PrismaService, actor: TeacherActor, requestedClassIds?: number[]): Promise<Prisma.ExamSessionWhereInput> {
  if (actor.role === 'admin' && !requestedClassIds) return {};
  const ids = actor.role === 'admin' ? requestedClassIds! : (await db.teacherClass.findMany({ where: { teacherId: actor.id, ...(requestedClassIds ? { classId: { in: requestedClassIds } } : {}) }, select: { classId: true } })).map(row => row.classId);
  const membership = { classId: { in: ids } };
  return { OR: [
    { classId: { in: ids } },
    { classId: null, student: { classes: { some: membership, ...(actor.role === 'admin' ? {} : { every: membership }) } } },
  ] };
}

export async function ensureSessionAccess(db: PrismaService, actor: TeacherActor, sessionId: number): Promise<void> {
  if (actor.role === 'admin') return;
  const scope = await teacherSessionWhere(db, actor);
  if (!await db.examSession.findFirst({ where: { id: sessionId, ...scope }, select: { id: true } })) throw new ForbiddenException('無權存取其他班級的作答場次；舊資料歸屬不明時請洽管理員');
}
