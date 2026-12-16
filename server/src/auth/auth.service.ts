import {verifyLogin} from './verify-login.js';
import { Injectable, Logger, UnauthorizedException, ForbiddenException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ensureStudentManageAccess, type TeacherActor } from './access';

import { studentPassword, studentResetPassword } from './student-password';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly teacherLoginFailures = new Map<string, { count: number; firstAt: number; lockedUntil?: number }>();
  private readonly passwordResetFailures = new Map<string, { count: number; firstAt: number; lockedUntil?: number }>();
  private readonly studentLoginFailures = new Map<string, { count: number; firstAt: number; lockedUntil?: number }>();
  private readonly studentResetRequests = new Map<string, number>();

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async studentFeedbackPreference(studentId: number, feedbackLanguage?: string) {
    const student = await this.prisma.student.findUnique({ where: { id: studentId, deletedAt: null }, select: { id: true, feedbackLanguage: true } });
    if (!student) throw new NotFoundException('學生不存在');
    if (feedbackLanguage === undefined) return { feedbackLanguage: student.feedbackLanguage };
    if (!['en-zh', 'en-vi', 'zh-TW', 'en', 'vi'].includes(feedbackLanguage)) throw new BadRequestException('不支援的回饋語言');
    return this.prisma.student.update({ where: { id: studentId, deletedAt: null }, data: { feedbackLanguage }, select: { feedbackLanguage: true } });
  }

  private assertNotRateLimited(key: string, bucket: Map<string, { count: number; firstAt: number; lockedUntil?: number }>) {
    const now = Date.now();
    const row = bucket.get(key);
    if (row?.lockedUntil && row.lockedUntil > now) {
      const minutes = Math.ceil((row.lockedUntil - now) / 60_000);
      throw new UnauthorizedException(`嘗試次數過多，請 ${minutes} 分鐘後再試`);
    }
    if (row && now - row.firstAt > 15 * 60_000) {
      bucket.delete(key);
    }
  }

  private recordFailure(key: string, bucket: Map<string, { count: number; firstAt: number; lockedUntil?: number }>) {
    const now = Date.now();
    const row = bucket.get(key);
    const next = !row || now - row.firstAt > 15 * 60_000
      ? { count: 1, firstAt: now }
      : { ...row, count: row.count + 1 };
    if (next.count >= 10) {
      next.lockedUntil = now + 15 * 60_000;
    }
    bucket.set(key, next);
  }

  private clearFailure(key: string, bucket: Map<string, { count: number; firstAt: number; lockedUntil?: number }>) {
    bucket.delete(key);
  }

  async validateTeacher(email: string, password: string) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    this.assertNotRateLimited(normalizedEmail, this.teacherLoginFailures);
    const teacher = await this.prisma.teacher.findUnique({
      where: { email: normalizedEmail },
    });
    if (!teacher) {
      this.recordFailure(normalizedEmail, this.teacherLoginFailures);
      throw new UnauthorizedException('帳號或密碼錯誤');
    }

    const isValid = await verifyLogin(password, teacher.passwordHash);
    if (!isValid) {
      this.recordFailure(normalizedEmail, this.teacherLoginFailures);
      throw new UnauthorizedException('帳號或密碼錯誤');
    }

    this.clearFailure(normalizedEmail, this.teacherLoginFailures);
    return teacher;
  }

  async switchAdmin(authorization?: string) {
    if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) throw new UnauthorizedException();
    const response = await fetch('http://speaking-api:3002/api/users/me', {
      headers: { Authorization: authorization }, redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new UnauthorizedException();
    const source = await response.json() as { role?: unknown; email?: unknown } | null;
    if (source?.role !== 'ADMIN' || typeof source.email !== 'string') throw new ForbiddenException();
    const sourceAlias = process.env.SPEAKING_SWITCH_ADMIN_EMAIL ?? (process.env.NODE_ENV === 'development' ? 'admin@speaking.outwise.local' : undefined);
    const targetAlias = process.env.WRITING_SWITCH_ADMIN_EMAIL ?? (process.env.NODE_ENV === 'development' ? 'admin@writing.outwise.local' : undefined);
    const email = sourceAlias && targetAlias && source.email === sourceAlias ? targetAlias : source.email;
    const teacher = await this.prisma.teacher.findUnique({ where: { email } });
    if (teacher?.role !== 'admin') throw new ForbiddenException();
    return this.issueTeacherSession(teacher);
  }

  async login(email: string, password: string) {
    const teacher = await this.validateTeacher(email, password);
    if (!['admin', 'teacher'].includes(teacher.role)) throw new UnauthorizedException('帳號角色尚未啟用');
    return this.issueTeacherSession(teacher);
  }

  private issueTeacherSession(teacher: { id: number; email: string; role: string; name: string; authVersion: number }) {
    const payload = { sub: teacher.id, email: teacher.email, role: teacher.role, authVersion: teacher.authVersion };
    try {
      const accessToken = this.jwtService.sign(payload);
      return {
        accessToken,
        teacher: {
          id: teacher.id,
          email: teacher.email,
          name: teacher.name,
          role: teacher.role,
        },
      };
    } catch (err) {
      this.logger.error(
        `JWT 簽章失敗（請檢查 JWT_SECRET、JWT_EXPIRES_IN）：teacherId=${teacher.id}`,
        err instanceof Error ? err.stack : String(err),
      );
      throw err;
    }
  }

  async loginAccount(account: string, password: string) {
    const normalized = account.trim();
    const teacher = await this.prisma.teacher.findUnique({
      where: { email: normalized.toLowerCase() }, select: { id: true },
    });
    if (teacher) {
      const session = await this.login(normalized, password);
      return { ...session, role: session.teacher.role };
    }
    const { student, accessToken } = await this.verifyStudent(normalized, password);
    const classNames = student.classes.map(row => row.class.name);
    return {
      accessToken,
      role: 'student' as const,
      student: {
        id: student.id, studentId: student.studentId, name: student.name,
        schoolName: student.schoolName,
        classIds: student.classes.map(row => row.class.id),
        classNames, className: classNames.join('、'),
      },
    };
  }

  async hashPassword(password: string, minimumLength = 8): Promise<string> {
    if (typeof password !== 'string' || password.length < minimumLength || Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException(`密碼須至少 ${minimumLength} 個字元，且不得超過 72 UTF-8 位元組`);
    }
    return bcrypt.hash(password, 12);
  }

  async verifyStudent(studentId: string, password: string) {
    const normalized = String(studentId || '').trim();
    this.assertNotRateLimited(normalized, this.studentLoginFailures);
    const student = await this.prisma.student.findUnique({
      where: { accountKey: normalized, deletedAt: null },
      omit: { passwordHash: false },
      include: {
        classes: {
          where: { removedAt: null, class: { deletedAt: null } },
          include: {
            class: { select: { id: true, name: true } },
          },
          orderBy: { classId: 'asc' },
        },
      },
    });

    if (!student || !student.passwordHash || typeof password !== 'string' ||
      (student.lockedUntil && student.lockedUntil > new Date()) ||
      !(await verifyLogin(password, student.passwordHash))) {
      this.recordFailure(normalized, this.studentLoginFailures);
      throw new UnauthorizedException('學號或密碼錯誤，請確認後重新輸入');
    }

    await this.prisma.student.update({
      where: { id: student.id },
      data: { loginAttempts: 0, lockedUntil: null },
    });
    this.clearFailure(normalized, this.studentLoginFailures);

    const accessToken = this.jwtService.sign(
      { sub: student.id, studentId: student.studentId, role: 'student', type: 'student', authVersion: student.authVersion },
      { expiresIn: process.env.STUDENT_JWT_EXPIRES_IN || '8h' },
    );

    const { passwordHash: _passwordHash, ...publicStudent } = student;
    return { student: publicStudent, accessToken };
  }

  async requestStudentPasswordReset(studentId: string) {
    const normalized = String(studentId || '').trim();
    const response = { message: '若學號有效，重設申請已送交所屬老師與管理員，請向老師確認處理進度。' };
    const last = this.studentResetRequests.get(normalized);
    if (last && Date.now() - last < 60_000) return response;
    if (this.studentResetRequests.size > 10_000) this.studentResetRequests.clear();
    this.studentResetRequests.set(normalized, Date.now());
    const student = await this.prisma.student.findUnique({ where: { accountKey: normalized, deletedAt: null }, select: { id: true } });
    if (!student) return response;
    try {
      await this.prisma.studentPasswordResetRequest.create({ data: { studentId: student.id } });
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
    }
    return response;
  }

  async listStudentPasswordResets(actor: TeacherActor) {
    return this.prisma.studentPasswordResetRequest.findMany({
      where: { status: 'pending', student: { deletedAt: null, ...(actor.role === 'admin' ? {} : {
        classes: { some: { removedAt: null, class: { deletedAt: null, teachers: { some: { teacherId: actor.id } } } } },
      }) } },
      select: { id: true, requestedAt: true, student: { select: {
        id: true, studentId: true, name: true, classes: {
          where: { removedAt: null, class: { deletedAt: null, ...(actor.role === 'admin' ? {} : { teachers: { some: { teacherId: actor.id } } }) } },
          select: { class: { select: { id: true, name: true } } },
        },
      } } },
      orderBy: { requestedAt: 'asc' },
      take: 500,
    });
  }

  clearStudentLoginFailures(studentId: string) {
    this.clearFailure(studentId, this.studentLoginFailures);
    this.studentResetRequests.delete(studentId);
  }

  async resolveStudentPasswordReset(requestId: number, actor: TeacherActor, newPassword: string) {
    const request = await this.prisma.studentPasswordResetRequest.findUnique({ where: { id: requestId }, include: { student: { select: { deletedAt: true, studentId: true } } } });
    if (!request) throw new NotFoundException('申請不存在');
    if (request.student.deletedAt) throw new NotFoundException('學生帳號已刪除');
    await ensureStudentManageAccess(this.prisma, actor, request.studentId);
    const passwordHash = await this.hashPassword(studentResetPassword(newPassword), 6);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.studentPasswordResetRequest.updateMany({
        where: { id: requestId, status: 'pending' },
        data: { status: 'resolved', handledAt: new Date(), handledBy: actor.id },
      });
      if (!claimed.count) throw new ConflictException('此申請已處理，請重新整理');
      await tx.student.update({ where: { id: request.studentId, deletedAt: null }, data: {
        passwordHash, passwordChangedAt: new Date(), authVersion: { increment: 1 }, loginAttempts: 0, lockedUntil: null,
      } });
    });
    this.clearStudentLoginFailures(request.student.studentId);
    return { message: '已重設學生密碼，請私下交給學生。' };
  }

  async changeStudentPassword(id: number, currentPassword: string, newPassword: string) {
    const key = `change:${id}`;
    this.assertNotRateLimited(key, this.studentLoginFailures);
    const student = await this.prisma.student.findUnique({ where: { id, deletedAt: null }, omit: { passwordHash: false } });
    if (!student?.passwordHash || !(await bcrypt.compare(currentPassword, student.passwordHash))) {
      this.recordFailure(key, this.studentLoginFailures);
      throw new ForbiddenException('目前密碼錯誤');
    }
    const passwordHash = await this.hashPassword(studentPassword(newPassword), 6);
    const changed = await this.prisma.student.updateMany({
      where: { id, authVersion: student.authVersion, passwordHash: student.passwordHash },
      data: { passwordHash, passwordChangedAt: new Date(), authVersion: { increment: 1 } },
    });
    if (!changed.count) throw new ConflictException('密碼已變更，請重新登入');
    this.clearFailure(key, this.studentLoginFailures);
    return { message: '密碼已更新，請重新登入。' };
  }
  
  async requestPasswordReset(email: string) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    this.assertNotRateLimited(normalizedEmail, this.passwordResetFailures);
    const teacher = await this.prisma.teacher.findUnique({ where: { email: normalizedEmail } });
    if (!teacher || !['admin', 'teacher'].includes(teacher.role)) {
      this.recordFailure(normalizedEmail, this.passwordResetFailures);
      return { message: '若此電子郵件存在，6 位數驗證碼將會寄出' };
    }

    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const tokenHash = crypto.createHash('sha256').update(`${teacher.id}:${code}`).digest('hex');
    const expires = new Date(Date.now() + 10 * 60 * 1000);

    const claimed = await this.prisma.teacher.updateMany({
      where: { id: teacher.id, OR: [{ resetRequestedAt: null }, { resetRequestedAt: { lte: new Date(Date.now() - 60_000) } }] },
      data: {
        resetPasswordToken: tokenHash,
        resetPasswordExpires: expires,
        resetRequestedAt: new Date(),
        resetAttempts: 0,
      },
    });
    if (!claimed.count) return { message: '若此電子郵件存在，6 位數驗證碼將會寄出' };
    try {
      await this.sendPasswordResetEmail(normalizedEmail, teacher.name, code);
    } catch {
      await this.prisma.teacher.updateMany({ where: { id: teacher.id, resetPasswordToken: tokenHash },
        data: { resetPasswordToken: null, resetPasswordExpires: null, resetRequestedAt: null } });
      throw new BadRequestException('系統目前無法寄送驗證信，請稍後再試或聯絡管理員');
    }

    this.clearFailure(normalizedEmail, this.passwordResetFailures);
    return { message: '若此電子郵件存在，6 位數驗證碼將會寄出' };
  }

  private async sendPasswordResetEmail(email: string, name: string, code: string) {
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = String(process.env.SMTP_SECURE || 'true').toLowerCase() === 'true';
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const fromName = process.env.MAIL_FROM_NAME || 'AIEnglishWise';
    const fromEmail = process.env.MAIL_FROM_EMAIL || user;

    if (!user || !pass || !fromEmail) {
      this.logger.error('SMTP 設定不完整，無法寄送重設密碼驗證碼');
      throw new BadRequestException('系統目前無法寄送驗證信，請聯絡管理員');
    }

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: email,
      subject: `${fromName} 密碼重設驗證碼`,
      text: [
        `您好 ${name || ''}：`,
        '',
        '您已申請重設密碼。',
        `您的 6 位數驗證碼為：${code}`,
        '驗證碼有效時間為 10 分鐘。',
        '若這不是您本人操作，請忽略此信件。',
      ].join('\n'),
      html: `
        <div style="font-family: Arial, 'Noto Sans TC', sans-serif; line-height: 1.7; color: #222;">
          <h2 style="margin: 0 0 12px;">AIEnglishWise</h2>
          <p>您好：</p>
          <p>您已申請重設密碼，請在系統中輸入以下 <strong>6 位數驗證碼</strong>：</p>
          <p style="font-size: 28px; letter-spacing: 6px; font-weight: 700; color: #7a4b2f;">${code}</p>
          <p>驗證碼有效時間為 <strong>10 分鐘</strong>。</p>
          <p>若這不是您本人操作，請忽略此信件。</p>
        </div>
      `,
    });
  }

  async resetPassword(email: string, code: string, newPassword: string) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    this.assertNotRateLimited(normalizedEmail, this.passwordResetFailures);
    const teacher = await this.prisma.teacher.findUnique({ where: { email: normalizedEmail } });
    const tokenHash = teacher ? crypto.createHash('sha256').update(`${teacher.id}:${code}`).digest('hex') : '';

    if (!teacher || !['admin', 'teacher'].includes(teacher.role) || teacher.resetAttempts >= 5 ||
      teacher.resetPasswordToken !== tokenHash || !teacher.resetPasswordExpires || teacher.resetPasswordExpires <= new Date()) {
      if (teacher) await this.prisma.teacher.updateMany({ where: { id: teacher.id, resetAttempts: { lt: 5 } }, data: { resetAttempts: { increment: 1 } } });
      this.recordFailure(normalizedEmail, this.passwordResetFailures);
      throw new BadRequestException('驗證碼無效或已過期');
    }

    const passwordHash = await this.hashPassword(newPassword);

    const changed = await this.prisma.teacher.updateMany({
      where: { id: teacher.id, resetPasswordToken: tokenHash, resetPasswordExpires: { gt: new Date() }, resetAttempts: { lt: 5 } },
      data: {
        passwordHash,
        resetPasswordToken: null,
        resetPasswordExpires: null,
        authVersion: { increment: 1 },
      },
    });
    if (!changed.count) throw new BadRequestException('驗證碼無效或已過期');

    this.clearFailure(normalizedEmail, this.passwordResetFailures);
    return { message: '密碼重設成功，請重新登入' };
  }
}
