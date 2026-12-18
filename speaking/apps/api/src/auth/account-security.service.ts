import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '@speakingwise/shared';
import { PrismaService } from '../prisma/prisma.service.js';

// Student import, edits, password resets and account creation moved to the account center.
// Only activity credits and per-teacher AI credits stay on this platform.
@Injectable()
export class AccountSecurityService {
  constructor(private readonly prisma: PrismaService) {}

  private requireStaff(actor: AuthUser) {
    if (!['TEACHER', 'ADMIN'].includes(actor.role ?? '')) throw new ForbiddenException('Staff access required');
  }


  async classBalance(actor: AuthUser, classId: string) {
    if (actor.role !== 'ADMIN') throw new ForbiddenException();
    const rows = await this.prisma.$queryRaw<{ remaining: number | null }[]>`SELECT activity_credits AS remaining FROM speaking_classes WHERE id=${classId}::uuid AND "deletedAt" IS NULL`;
    if (!rows.length) throw new NotFoundException('Class not found');
    return rows[0];
  }

  async grantClassCredits(actor: AuthUser, classId: string, amount: number, requestId: string) {
    if (actor.role !== 'ADMIN') throw new ForbiddenException();
    return this.prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM speaking_classes WHERE id=${classId}::uuid AND "deletedAt" IS NULL FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Class not found');
      const inserted = await tx.$executeRaw`INSERT INTO class_activity_grants(request_id,class_id,admin_id,amount)
        VALUES (${requestId}::uuid,${classId}::uuid,${actor.id}::uuid,${amount}) ON CONFLICT DO NOTHING`;
      if (inserted) {
        await tx.$executeRaw`UPDATE speaking_classes SET activity_credits=COALESCE(activity_credits,0)+${amount} WHERE id=${classId}::uuid`;
      } else {
        const [match] = await tx.$queryRaw<{ id: string }[]>`SELECT request_id AS id FROM class_activity_grants WHERE request_id=${requestId}::uuid AND class_id=${classId}::uuid AND admin_id=${actor.id}::uuid AND amount=${amount}`;
        if (!match) throw new ConflictException('Top-up request has different details');
      }
      const [balance] = await tx.$queryRaw<{ remaining: number }[]>`SELECT activity_credits AS remaining FROM speaking_classes WHERE id=${classId}::uuid`;
      return balance;
    });
  }
  async myCredits(actor: AuthUser) {
    this.requireStaff(actor);
    if (actor.role === 'ADMIN') return { remaining: null };
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id }, select: { speakingCredits: true } });
    return { remaining: user.speakingCredits };
  }

  async teacherCredits(actor: AuthUser) {
    if (actor.role !== 'ADMIN') throw new ForbiddenException();
    const users = await this.prisma.user.findMany({
      where: { role: 'TEACHER', deletedAt: null }, select: { id: true, email: true, name: true, speakingCredits: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return users.map(({ speakingCredits, ...user }) => ({ ...user, remaining: speakingCredits }));
  }

  async grantCredits(actor: AuthUser, teacherId: string, amount: number, requestId: string) {
    if (actor.role !== 'ADMIN') throw new ForbiddenException();
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${requestId}))`;
      const previous = await tx.speakingCreditGrant.findUnique({ where: { requestId } });
      if (previous) {
        if (previous.teacherId !== teacherId || previous.grantedBy !== actor.id || previous.amount !== amount)
          throw new ConflictException('Top-up request has different details');
      } else {
        const updated = await tx.user.updateMany({
          where: { id: teacherId, role: 'TEACHER', deletedAt: null, speakingCredits: { lte: 2147483647 - amount } },
          data: { speakingCredits: { increment: amount } },
        });
        if (!updated.count) throw new BadRequestException('Check the teacher and top-up amount');
        await tx.speakingCreditGrant.create({ data: { requestId, teacherId, grantedBy: actor.id, amount } });
      }
      const user = await tx.user.findUniqueOrThrow({ where: { id: teacherId }, select: { speakingCredits: true } });
      return { remaining: user.speakingCredits };
    });
  }
}
