import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export async function withStudentTransaction<T>(prisma: PrismaService, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); }
    catch (error) { if ((error as { code?: string }).code !== 'P2034') throw error; }
  }
  throw new ConflictException('資料同時被修改，請重新整理後重試');
}

export async function retireStudentAccounts(tx: Prisma.TransactionClient, ids: number[], actorId: number) {
  if (!ids.length) return 0;
  const now = new Date();
  const result = await tx.student.updateMany({ where: { id: { in: ids }, deletedAt: null }, data: {
    deletedAt: now, accountKey: null, passwordHash: null, authVersion: { increment: 1 }, loginAttempts: 0, lockedUntil: null,
  } });
  await tx.studentClass.updateMany({ where: { studentId: { in: ids }, removedAt: null }, data: { removedAt: now } });
  await tx.examSession.updateMany({ where: { studentId: { in: ids }, status: { in: ['pending','in_progress','paused'] } }, data: { status: 'cancelled', resultFlag: 'student_deleted' } });
  await tx.studentPasswordResetRequest.updateMany({ where: { studentId: { in: ids }, status: 'pending' },
    data: { status: 'cancelled', handledAt: now, handledBy: actorId } });
  return result.count;
}
