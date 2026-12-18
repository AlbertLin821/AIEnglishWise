import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Staff accounts, passwords and roles live in the account center; Writing keeps profiles readable and owns AI credits. */
@Injectable()
export class TeachersService {
  constructor(private prisma: PrismaService) {}


  async classBalance(classId: number) {
    const rows = await this.prisma.$queryRaw<{ remaining: number | null }[]>`SELECT activity_credits AS remaining FROM classes WHERE id=${classId}::integer AND deleted_at IS NULL`;
    if (!rows.length) throw new NotFoundException('Class not found');
    return rows[0];
  }

  async grantClassCredits(adminId: number, classId: number, amount: number, requestId: string) {
    return this.prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM classes WHERE id=${classId}::integer AND deleted_at IS NULL FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Class not found');
      const inserted = await tx.$executeRaw`INSERT INTO class_activity_grants(request_id,class_id,admin_id,amount)
        VALUES (${requestId}::uuid,${classId}::integer,${adminId}::integer,${amount}) ON CONFLICT DO NOTHING`;
      if (inserted) {
        await tx.$executeRaw`UPDATE classes SET activity_credits=COALESCE(activity_credits,0)+${amount} WHERE id=${classId}::integer`;
      } else {
        const [match] = await tx.$queryRaw<{ id: string }[]>`SELECT request_id AS id FROM class_activity_grants WHERE request_id=${requestId}::uuid AND class_id=${classId}::integer AND admin_id=${adminId}::integer AND amount=${amount}`;
        if (!match) throw new ConflictException('Top-up request has different details');
      }
      const [balance] = await tx.$queryRaw<{ remaining: number }[]>`SELECT activity_credits AS remaining FROM classes WHERE id=${classId}::integer`;
      return balance;
    });
  }
  async findAll() {
    return this.prisma.teacher.findMany({
      select: { id: true, email: true, name: true, role: true, aiCredits: true, createdAt: true },
    });
  }

  async findById(id: number) {
    return this.prisma.teacher.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, role: true, aiCredits: true, createdAt: true },
    });
  }

  async grantCredits(adminId: number, teacherId: number, amount: number, id: string) {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
      const existing = await tx.teacherCreditGrant.findUnique({ where: { id } });
      if (existing) {
        if (existing.adminId !== adminId || existing.teacherId !== teacherId || existing.amount !== amount)
          throw new ConflictException('儲值請求內容不同');
        return existing;
      }
      const updated = await tx.teacher.updateMany({
        where: { id: teacherId, role: 'teacher', aiCredits: { lte: 2147483647 - amount } },
        data: { aiCredits: { increment: amount } },
      });
      if (!updated.count) throw new BadRequestException('請確認老師帳號及儲值數量');
      return tx.teacherCreditGrant.create({ data: { id, teacherId, adminId, amount } });
    });
  }
}
