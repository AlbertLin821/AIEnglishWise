import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
export type BulkImportTeacherRow = {
  email: string;
  password: string;
  name: string;
  role?: string;
};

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

  async findByEmail(email: string) {
    return this.prisma.teacher.findUnique({ where: { email } });
  }

  async create(data: any) {
    const email = String(data.email || '').trim().toLowerCase();
    const name = String(data.name || '').trim();
    const password = String(data.password || '');
    const role = String(data.role || 'teacher').trim();

    if (!email || !name || !password) {
      throw new BadRequestException('電子郵件、姓名與密碼不可空白');
    }
    if (!['teacher', 'admin'].includes(role)) {
      throw new BadRequestException('角色無效');
    }
    if (password.length < 8) {
      throw new BadRequestException('密碼至少須 8 個字元');
    }
    if (data.provisionRequestId) {
      const previous = await this.prisma.teacher.findUnique({ where: { provisionRequestId: data.provisionRequestId } });
      if (previous) {
        if (previous.email !== email || previous.name !== name || previous.role !== role || !await bcrypt.compare(password, previous.passwordHash)) throw new ConflictException('同一開通請求的資料不一致');
        return { id: previous.id, email, name, role: previous.role, createdAt: previous.createdAt };
      }
    }

    const existing = await this.prisma.teacher.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('此電子郵件已被使用');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    try { return await this.prisma.teacher.create({
      data: {
        email,
        name,
        passwordHash,
        role,
        provisionRequestId: data.provisionRequestId,
      },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    }); } catch (error) {
      if (data.provisionRequestId && (error as { code?: string }).code === 'P2002') {
        const previous = await this.prisma.teacher.findUnique({ where: { provisionRequestId: data.provisionRequestId } });
        if (previous && previous.email === email && previous.name === name && previous.role === role && await bcrypt.compare(password, previous.passwordHash)) return { id: previous.id, email, name, role, createdAt: previous.createdAt };
      }
      throw error;
    }
  }

  async bulkImport(rows: BulkImportTeacherRow[]) {
    if (!Array.isArray(rows)) {
      throw new BadRequestException('匯入資料格式錯誤');
    }
    const results = { created: 0, updated: 0, errors: [] as string[] };
    const dedupedRows = new Map<string, BulkImportTeacherRow>();
    const duplicateEmails = new Set<string>();

    for (const row of rows) {
      const email = String(row.email || '').trim().toLowerCase();
      const name = String(row.name || '').trim();
      const password = String(row.password || '').trim();
      const role = String(row.role || 'teacher').trim().toLowerCase();

      if (!email || !name || !password) {
        results.errors.push(`${row.email || '（空白電子郵件）'}: 電子郵件、姓名與密碼不可空白`);
        continue;
      }
      if (!['teacher', 'admin'].includes(role)) {
        results.errors.push(`${email}: 角色無效（僅允許 teacher/admin）`);
        continue;
      }
      if (password.length < 8) {
        results.errors.push(`${email}: 密碼至少須 8 個字元`);
        continue;
      }
      if (dedupedRows.has(email)) {
        duplicateEmails.add(email);
        continue;
      }
      dedupedRows.set(email, { email, name, password, role });
    }

    if (duplicateEmails.size > 0) {
      results.errors.push(`重複電子郵件: ${[...duplicateEmails].sort().join('、')}`);
      return results;
    }

    const validRows = [...dedupedRows.values()];
    if (validRows.length === 0) {
      return results;
    }

    const existingTeachers = await this.prisma.teacher.findMany({
      where: { email: { in: validRows.map((row) => row.email) } },
      select: { id: true, email: true, name: true, role: true },
    });
    const existingByEmail = new Map(existingTeachers.map((teacher) => [teacher.email, teacher] as const));

    for (const row of validRows) {
      const passwordHash = await bcrypt.hash(row.password, 12);
      const existing = existingByEmail.get(row.email);
      if (existing) {
        await this.prisma.teacher.update({
          where: { id: existing.id },
          data: {
            name: row.name,
            role: row.role || 'teacher',
            passwordHash,
            authVersion: { increment: 1 },
            resetPasswordToken: null,
            resetPasswordExpires: null,
          },
        });
        results.updated += 1;
      } else {
        await this.prisma.teacher.create({
          data: {
            email: row.email,
            name: row.name,
            role: row.role || 'teacher',
            passwordHash,
          },
        });
        results.created += 1;
      }
    }

    return results;
  }

  async updatePassword(id: number, newPassword: string) {
    const trimmed = typeof newPassword === 'string' ? newPassword.trim() : '';
    if (trimmed.length === 0) {
      throw new BadRequestException('密碼不可為空白');
    }
    if (trimmed.length < 8) {
      throw new BadRequestException('密碼至少須 8 個字元');
    }

    const exists = await this.prisma.teacher.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) {
      throw new NotFoundException('找不到此教師帳號');
    }

    const passwordHash = await bcrypt.hash(trimmed, 12);
    return this.prisma.teacher.update({
      where: { id },
      data: { passwordHash, authVersion: { increment: 1 }, resetPasswordToken: null, resetPasswordExpires: null },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
  }

  async updateRole(actorId: number, targetId: number, role: string) {
    const nextRole = String(role || '').trim().toLowerCase();
    if (!['teacher', 'admin'].includes(nextRole)) {
      throw new BadRequestException('角色無效');
    }
    if (actorId === targetId) {
      throw new BadRequestException('不可修改目前登入帳號的角色');
    }

    const target = await this.prisma.teacher.findUnique({
      where: { id: targetId },
      select: { id: true, role: true },
    });
    if (!target) {
      throw new NotFoundException('找不到此教師帳號');
    }

    if (target.role === 'admin' && nextRole !== 'admin') {
      const adminCount = await this.prisma.teacher.count({ where: { role: 'admin' } });
      if (adminCount <= 1) {
        throw new ConflictException('系統至少需保留一位管理員');
      }
    }

    return this.prisma.teacher.update({
      where: { id: targetId },
      data: { role: nextRole, authVersion: { increment: 1 } },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
  }

  async updateOwnPassword(id: number, currentPassword: string, newPassword: string) {
    const current = typeof currentPassword === 'string' ? currentPassword : '';
    const next = typeof newPassword === 'string' ? newPassword.trim() : '';
    if (next.length < 8) {
      throw new BadRequestException('密碼至少須 8 個字元');
    }

    const teacher = await this.prisma.teacher.findUnique({
      where: { id },
      select: { id: true, passwordHash: true },
    });
    if (!teacher) {
      throw new NotFoundException('找不到此教師帳號');
    }

    const valid = await bcrypt.compare(current, teacher.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('目前密碼錯誤');
    }

    const passwordHash = await bcrypt.hash(next, 12);
    await this.prisma.teacher.update({
      where: { id },
      data: { passwordHash, authVersion: { increment: 1 }, resetPasswordToken: null, resetPasswordExpires: null },
    });
    return { ok: true };
  }

  /**
   * 管理員刪除教師（含其他管理員）。不可刪除自己；至少保留一位管理員；
   * 若為班級／考卷建立者則不可刪（須先處理關聯資料）。
   */
  async deleteTeacher(actorId: number, targetId: number) {
    if (actorId === targetId) {
      throw new BadRequestException('不可刪除目前登入中的帳號');
    }

    const target = await this.prisma.teacher.findUnique({ where: { id: targetId } });
    if (!target) {
      throw new NotFoundException('找不到此教師帳號');
    }

    if (target.role === 'admin') {
      const adminCount = await this.prisma.teacher.count({ where: { role: 'admin' } });
      if (adminCount <= 1) {
        throw new ConflictException('系統至少需保留一位管理員');
      }
    }

    const classCount = await this.prisma.class.count({ where: { createdBy: targetId } });
    if (classCount > 0) {
      throw new ConflictException(
        `此帳號為 ${classCount} 個班級的建立者，請先刪除相關班級或改由其他教師建立後再刪除帳號`,
      );
    }

    const examCount = await this.prisma.exam.count({
      where: {
        createdBy: targetId,
        deletedAt: null,
      },
    });
    if (examCount > 0) {
      throw new ConflictException(
        `此帳號為 ${examCount} 份考卷的建立者，請先刪除或處理相關考卷後再刪除帳號`,
      );
    }

    // 已軟刪除的考卷仍保留外鍵到建立者；刪除帳號前改掛到目前操作的管理者。
    await this.prisma.exam.updateMany({
      where: {
        createdBy: targetId,
        deletedAt: { not: null },
      },
      data: { createdBy: actorId },
    });

    await this.prisma.cheatLog.updateMany({
      where: { resolvedBy: targetId },
      data: { resolvedBy: null },
    });

    await this.prisma.teacher.delete({ where: { id: targetId } });
    return { ok: true, id: targetId };
  }

  async inviteTeacher(email: string) {
    const token = Math.random().toString(36).substring(2, 15);
    const expires = new Date();
    expires.setHours(expires.getHours() + 24);

    await this.prisma.teacher.upsert({
      where: { email },
      update: {
        inviteToken: token,
        inviteExpires: expires,
      },
      create: {
        email,
        passwordHash: '',
        name: 'Pending Teacher',
        role: 'teacher',
        inviteToken: token,
        inviteExpires: expires,
      },
    });

    console.log(`[INVITE] Teacher invited: ${email}.`);
    return { email, token, expires };
  }

  async verifyInvite(email: string, token: string) {
    const teacher = await this.prisma.teacher.findUnique({
      where: { email },
    });

    if (!teacher || teacher.inviteToken !== token || !teacher.inviteExpires || teacher.inviteExpires < new Date()) {
      return null;
    }

    await this.prisma.teacher.update({
      where: { id: teacher.id },
      data: {
        inviteToken: null,
        inviteExpires: null,
      },
    });

    return teacher;
  }

}
