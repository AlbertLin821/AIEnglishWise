import { assignedClass } from '../users/class-access.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '@speakingwise/shared';
import { PrismaService } from '../prisma/prisma.service.js';

import { individualPasswords, resetPasswords, studentPassword, studentResetPassword } from './student-password.js';

@Injectable()
export class AccountSecurityService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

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

  private async changeCredentials(tx: Prisma.TransactionClient, userId: string, passwordHash: string) {
    const changed = await tx.user.updateMany({ where: { id: userId, role: 'STUDENT' }, data: { passwordHash, passwordChangedAt: new Date(), authVersion: { increment: 1 }, resetCodeHash: null, resetCodeExpiresAt: null } });
    if (!changed.count) throw new ConflictException('Student account changed');
    await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async requestStudentReset(email: string) {
    const response = { accepted: true };
    const student = await this.prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
    if (student?.role !== 'STUDENT') return response;
    try { await this.prisma.studentPasswordRequest.create({ data: { userId: student.id } }); }
    catch (error) { if ((error as { code?: string }).code !== 'P2002') throw error; }
    return response;
  }

  async requests(actor: AuthUser) {
    this.requireStaff(actor);
    return this.prisma.studentPasswordRequest.findMany({
      where: { status: 'pending', student: { role: 'STUDENT', ...(actor.role === 'ADMIN' ? {} : { memberships: { some: { removedAt: null, classroom: { ...assignedClass(actor.id), deletedAt: null } } } }) } },
      select: { id: true, requestedAt: true, student: { select: { id: true, email: true, name: true, memberships: {
        where: { removedAt: null, classroom: { deletedAt: null, ...(actor.role === 'ADMIN' ? {} : { ...assignedClass(actor.id) }) } },
        select: { classroom: { select: { id: true, name: true } } },
      } } } }, orderBy: { requestedAt: 'asc' }, take: 500,
    });
  }

  async resolve(actor: AuthUser, id: string, newPassword: string) {
    this.requireStaff(actor);
    const passwordHash = await bcrypt.hash(studentResetPassword(newPassword), 12);
    await this.prisma.$transaction(async tx => {
      const request = await tx.studentPasswordRequest.findUnique({ where: { id }, include: { student: { select: { role: true, memberships: { where: { removedAt: null, classroom: { deletedAt: null } }, select: { classroom: { select: { teacherId: true, assistants: {select:{teacherId:true}} } } } } } } } });
      if (!request || request.student.role !== 'STUDENT') throw new NotFoundException('Request not found');
      if (actor.role !== 'ADMIN' && !request.student.memberships.some(row => row.classroom.teacherId === actor.id || row.classroom.assistants.some(a=>a.teacherId===actor.id))) throw new ForbiddenException('Class access denied');
      const claimed = await tx.studentPasswordRequest.updateMany({ where: { id, status: 'pending' }, data: { status: 'resolved', handledAt: new Date(), handledBy: actor.id } });
      if (!claimed.count) throw new ConflictException('Request already handled');
      await this.changeCredentials(tx, request.userId, passwordHash);
    });
    return { updated: true };
  }

  async changePassword(userId: string, currentPassword: string, nextPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) throw new ForbiddenException('Current password is incorrect');
    if (user.role === 'STUDENT') studentPassword(nextPassword);
    const minimumLength = user.role === 'STUDENT' ? 6 : 8;
    if (nextPassword.length < minimumLength || Buffer.byteLength(nextPassword, 'utf8') > 72) {
      throw new BadRequestException(`Password must contain at least ${minimumLength} characters and at most 72 UTF-8 bytes`);
    }
    const passwordHash = await bcrypt.hash(nextPassword, 12);
    await this.prisma.$transaction(async tx => {
      const changed = await tx.user.updateMany({ where: { id: userId, authVersion: user.authVersion }, data: { authVersion: { increment: 1 }, passwordChangedAt: new Date(), passwordHash, resetCodeHash: null, resetCodeExpiresAt: null } });
      if (!changed.count) throw new ConflictException('Password changed. Sign in again');
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    return { updated: true };
  }

  private digest(id: string, code: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET')).update(`${id}:${code}`).digest('hex');
  }

  async requestEmailCode(email: string) {
    const response = { accepted: true };
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !['TEACHER', 'ADMIN'].includes(user.role)) return response;
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const hash = this.digest(user.id, code);
    const claimed = await this.prisma.user.updateMany({
      where: { id: user.id, OR: [{ resetCodeRequestedAt: null }, { resetCodeRequestedAt: { lte: new Date(Date.now() - 60_000) } }] },
      data: { resetCodeHash: hash, resetCodeExpiresAt: new Date(Date.now() + 600_000), resetCodeRequestedAt: new Date(), resetCodeAttempts: 0 },
    });
    if (!claimed.count) return response;
    try { await this.sendCode(email, code); }
    catch {
      await this.prisma.user.updateMany({ where: { id: user.id, resetCodeHash: hash }, data: { resetCodeHash: null, resetCodeExpiresAt: null, resetCodeRequestedAt: null } });
      throw new BadRequestException('Email delivery is unavailable. Please try again later');
    }
    return response;
  }

  async sendCode(email: string, code: string) {
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');
    if (!user || !pass) throw new Error('Mail transport is not configured');
    const transporter = nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST', 'smtp.gmail.com'), port: Number(this.config.get('SMTP_PORT', 465)),
      secure: String(this.config.get('SMTP_SECURE', 'true')) === 'true', auth: { user, pass },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    });
    await transporter.sendMail({ from: { name: 'AIEnglishWise', address: this.config.get<string>('MAIL_FROM_EMAIL')?.trim() || user },
      to: email, subject: 'AIEnglishWise password reset code', text: `Your verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this message.` });
  }

  async resetWithCode(email: string, code: string, nextPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const hash = user ? this.digest(user.id, code) : '';
    if (!user || !['TEACHER', 'ADMIN'].includes(user.role) || user.resetCodeHash !== hash || !user.resetCodeExpiresAt || user.resetCodeExpiresAt <= new Date() || user.resetCodeAttempts >= 5) {
      if (user) await this.prisma.user.updateMany({ where: { id: user.id, resetCodeAttempts: { lt: 5 } }, data: { resetCodeAttempts: { increment: 1 } } });
      throw new BadRequestException('Invalid or expired verification code');
    }
    const passwordHash = await bcrypt.hash(nextPassword, 12);
    await this.prisma.$transaction(async tx => {
      const consumed = await tx.user.updateMany({ where: { id: user.id, role: { in: ['ADMIN', 'TEACHER'] }, resetCodeHash: hash, resetCodeExpiresAt: { gt: new Date() }, resetCodeAttempts: { lt: 5 } },
        data: { passwordHash, passwordChangedAt: new Date(), authVersion: { increment: 1 }, resetCodeHash: null, resetCodeExpiresAt: null } });
      if (!consumed.count) throw new BadRequestException('Invalid or expired verification code');
      await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    return { updated: true };
  }

  private async checkRoster(db: Prisma.TransactionClient, actor: AuthUser, classId: string, ids: string[]) {
    this.requireStaff(actor);
    const classroom = await db.speakingClass.findFirst({ where: { id: classId, deletedAt: null,
      ...(actor.role === 'ADMIN' ? {} : { ...assignedClass(actor.id) }) }, select: { id: true } });
    if (!classroom) throw new ForbiddenException('Class access denied');
    if (ids.length && await db.classMember.count({ where: { classId, userId: { in: ids }, removedAt: null,
      user: { role: 'STUDENT', deletedAt: null } } }) !== ids.length) throw new ForbiddenException('Check class membership');
  }

  async editStudent(actor: AuthUser, input: { classId: string; studentId: string; name: string; schoolName: string }) {
    return this.prisma.$transaction(async tx => {
      await this.checkRoster(tx, actor, input.classId, [input.studentId]);
      return tx.user.update({ where: { id: input.studentId }, data: { name: input.name, schoolName: input.schoolName }, select: { id: true } });
    }, { isolationLevel: 'Serializable' });
  }

  async resetStudents(actor: AuthUser, input: { classId: string; studentIds: string[]; password?: string; passwords?: string[] }) {
    const { studentIds, classId } = input;
    await this.checkRoster(this.prisma, actor, classId, studentIds);
    const hashes = await Promise.all(resetPasswords(input).map(value => bcrypt.hash(value, 12)));
    return this.prisma.$transaction(async tx => {
      await this.checkRoster(tx, actor, classId, studentIds);
      for (const [i, id] of studentIds.entries()) await this.changeCredentials(tx, id, hashes[i]!);
      await tx.studentPasswordRequest.updateMany({ where: { userId: { in: studentIds }, status: 'pending' },
        data: { status: 'resolved', handledAt: new Date(), handledBy: actor.id } });
      return { updated: studentIds.length };
    }, { isolationLevel: 'Serializable' });
  }

  async importStudents(actor: AuthUser, input: {
    classId: string; initialPassword?: string; students: { email: string; name: string; schoolName: string; initialPassword?: string }[];
  }) {
    if (actor.role !== 'ADMIN') throw new ForbiddenException('Administrator access required');
    const { students, classId } = input;
    const emails = students.map(row => row.email);
    if (new Set(emails).size !== emails.length) throw new BadRequestException('Duplicate email');
    await this.checkRoster(this.prisma, actor, classId, []);
    const existing = await this.prisma.user.findMany({ where: { email: { in: emails } }, select: { email: true, role: true, deletedAt: true } });
    if (existing.some(user => user.role !== 'STUDENT' || user.deletedAt)) throw new ConflictException('Unavailable email');
    const known = new Set(existing.map(user => user.email));
    const incoming = students.filter(row => !known.has(row.email));
    const passwords = individualPasswords(incoming.map(row => row.initialPassword), input.initialPassword, incoming.map(row => row.email));
    const fresh = await Promise.all(incoming.map(async (row, i) => ({
      email: row.email, name: row.name, schoolName: row.schoolName, role: 'STUDENT' as const,
      accountEmail: row.email, passwordChangedAt: new Date(),
      passwordHash: await bcrypt.hash(passwords[i]!, 12),
    })));
    return this.prisma.$transaction(async tx => {
      await this.checkRoster(tx, actor, classId, []);
      if (fresh.length) await tx.user.createMany({ data: fresh });
      const users = await tx.user.findMany({ where: { email: { in: emails }, role: 'STUDENT', deletedAt: null }, select: { id: true } });
      if (users.length !== students.length) throw new ConflictException('Accounts changed');
      await tx.classMember.createMany({ data: users.map(user => ({ userId: user.id, classId })), skipDuplicates: true });
      await tx.classMember.updateMany({ where: { classId, userId: { in: users.map(user => user.id) }, removedAt: { not: null } }, data: { removedAt: null } });
      return { created: fresh.length, createdAccounts: fresh.map(row => row.email), existing: existing.length };
    }, { isolationLevel: 'Serializable' });
  }

  async createAccount(actor: AuthUser, input: { email: string; name: string; role: 'TEACHER' | 'STUDENT'; classId?: string; schoolName?: string; password?: string; provisionRequestId?: string }) {
    this.requireStaff(actor);
    if (input.role === 'TEACHER' && actor.role !== 'ADMIN') throw new ForbiddenException('Only administrators can create teachers');
    if (input.role === 'TEACHER' && !input.password) throw new BadRequestException('Set an initial teacher password');
    if (input.role === 'STUDENT' && !input.classId) throw new BadRequestException('Choose a class');
    if (input.provisionRequestId && input.role !== 'TEACHER') throw new BadRequestException('Provision keys apply only to teacher accounts');
    if (input.provisionRequestId) {
      const previous = await this.prisma.user.findUnique({ where: { provisionRequestId: input.provisionRequestId } });
      if (previous) {
        if (previous.deletedAt || previous.email !== input.email || previous.name !== input.name || previous.role !== input.role || !await bcrypt.compare(input.password!, previous.passwordHash)) throw new ConflictException('Provision request data changed');
        return { id: previous.id, email: previous.email, name: previous.name, role: previous.role };
      }
    }
    const passwordHash = await bcrypt.hash(input.role === 'STUDENT' ? studentPassword(input.password, input.email) : input.password!, 12);
    try {
      return await this.prisma.$transaction(async tx => {
        const currentActor = await tx.user.findUnique({ where: { id: actor.id }, select: { role: true } });
        if (!currentActor || (input.role === 'TEACHER' ? currentActor.role !== 'ADMIN' : !['ADMIN', 'TEACHER'].includes(currentActor.role))) throw new ForbiddenException('Account creation access denied');
        if (input.role === 'STUDENT') {
          const classroom = await tx.speakingClass.findFirst({ where: { id: input.classId, deletedAt: null, ...(actor.role === 'ADMIN' ? {} : { ...assignedClass(actor.id) }) }, select: { id: true } });
          if (!classroom) throw new ForbiddenException('Class access denied');
        }
        return tx.user.create({ data: { email: input.email, accountEmail: input.email, name: input.name, role: input.role, passwordHash, passwordChangedAt: new Date(), provisionRequestId: input.provisionRequestId,
          ...(input.role === 'STUDENT' ? { schoolName: input.schoolName ?? '', memberships: { create: { classId: input.classId! } } } : {}) }, select: { id: true, email: true, name: true, role: true } });
      });
    } catch (error) {
      if (input.provisionRequestId && (error as { code?: string }).code === 'P2002') {
        const previous = await this.prisma.user.findUnique({ where: { provisionRequestId: input.provisionRequestId } });
        if (previous && !previous.deletedAt && previous.email === input.email && previous.name === input.name && previous.role === input.role && await bcrypt.compare(input.password!, previous.passwordHash)) return { id: previous.id, email: previous.email, name: previous.name, role: previous.role };
      }
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Account already exists');
      throw error;
    }
  }
}
