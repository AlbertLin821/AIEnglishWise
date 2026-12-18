import { assignedClass } from '../users/class-access.js';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export type BankActor = { id: string; role?: string };
type Store = Pick<Prisma.TransactionClient, 'exam' | 'task' | 'user'>;
export function readableBanks(actor?: BankActor): Prisma.ExamWhereInput {
  if (actor?.role === 'ADMIN') return {};
  if (actor?.role === 'TEACHER') return { OR: [{ classId: null }, { scopeClass: { ...assignedClass(actor.id), deletedAt: null } }] };
  if (actor?.role === 'STUDENT') return { OR: [{ classId: null }, {
    scopeClass: { deletedAt: null, members: { some: { userId: actor.id, removedAt: null } } },
    publications: { some: { active: true, classroom: { deletedAt: null, members: { some: { userId: actor.id, removedAt: null } } } } },
  }] };
  return { classId: null };
}
export function editableBanks(actor: BankActor): Prisma.ExamWhereInput {
  if (actor.role === 'ADMIN') return { archivedAt: null };
  if (actor.role !== 'TEACHER') throw new ForbiddenException('Teacher access required');
  return { archivedAt: null, classId: { not: null }, scopeClass: { ...assignedClass(actor.id), deletedAt: null } };
}
export async function requireBankEditor(db: Store, actor: BankActor, examId: string) {
  const row = await db.exam.findFirst({ where: { id: examId, AND: [editableBanks(actor)] } });
  if (!row) throw new NotFoundException('Editable assessment not found');
  return row;
}
export async function requireTaskEditor(db: Store, actor: BankActor, taskId: string) {
  const task = await db.task.findUnique({ where: { id: taskId }, select: { examId: true } });
  if (!task) throw new NotFoundException('Question not found');
  return requireBankEditor(db, actor, task.examId);
}
/** A simultaneous practice request for the same question cannot unlock exam hints. */
export async function requirePracticeWindow(db: Pick<Prisma.TransactionClient,'examSession'>, userId: string, taskId: string) {
  const active = await db.examSession.findFirst({
    where:{userId,mode:'EXAM',status:'IN_PROGRESS',items:{some:{taskId}},OR:[{endsAt:null},{endsAt:{gt:new Date()}}]},
    select:{id:true},
  });
  if (active) throw new ForbiddenException('Practice is unavailable during this assessment');
}
export async function requireStudentBank(db: Store, userId: string, examId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  if (user?.role !== 'STUDENT') throw new ForbiddenException('Student access required');
  if (!user || !await db.exam.findFirst({ where: { id: examId, archivedAt: null, AND: [readableBanks(user)] }, select: { id: true } })) throw new NotFoundException('Assessment not available');
}
