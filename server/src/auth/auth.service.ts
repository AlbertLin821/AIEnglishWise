import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly teacherLoginFailures = new Map<string, { count: number; firstAt: number; lockedUntil?: number }>();
  private readonly passwordResetFailures = new Map<string, { count: number; firstAt: number; lockedUntil?: number }>();

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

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

    const isValid = await bcrypt.compare(password, teacher.passwordHash);
    if (!isValid) {
      this.recordFailure(normalizedEmail, this.teacherLoginFailures);
      throw new UnauthorizedException('帳號或密碼錯誤');
    }

    this.clearFailure(normalizedEmail, this.teacherLoginFailures);
    return teacher;
  }

  async login(email: string, password: string) {
    const teacher = await this.validateTeacher(email, password);
    const payload = { sub: teacher.id, email: teacher.email, role: teacher.role };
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

  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  async validateStudent(studentId: string) {
    const student = await this.prisma.student.findUnique({
      where: { studentId: studentId.trim() },
      include: {
        classes: {
          include: {
            class: { select: { id: true, name: true } },
          },
          orderBy: { classId: 'asc' },
        },
      },
    });

    if (!student) {
      throw new UnauthorizedException('查無此學號，請確認後重新輸入');
    }

    // Check if locked
    if (student.lockedUntil && student.lockedUntil > new Date()) {
      const remainMinutes = Math.ceil(
        (student.lockedUntil.getTime() - Date.now()) / 60000,
      );
      throw new UnauthorizedException(
        `帳號已鎖定，請 ${remainMinutes} 分鐘後再試`,
      );
    }

    // Reset attempts on success
    await this.prisma.student.update({
      where: { id: student.id },
      data: { loginAttempts: 0, lockedUntil: null },
    });

    return student;
  }

  async verifyStudent(studentId: string) {
    const normalized = String(studentId || '').trim();
    const student = await this.prisma.student.findUnique({
      where: { studentId: normalized },
      include: {
        classes: {
          include: {
            class: { select: { id: true, name: true } },
          },
          orderBy: { classId: 'asc' },
        },
      },
    });

    if (!student) {
      throw new UnauthorizedException('查無此學號，請確認後重新輸入');
    }
    if (student.lockedUntil && student.lockedUntil > new Date()) {
      const remainMinutes = Math.ceil((student.lockedUntil.getTime() - Date.now()) / 60000);
      throw new UnauthorizedException(`帳號已鎖定，請 ${remainMinutes} 分鐘後再試`);
    }

    if (student.loginAttempts >= 5) {
      await this.prisma.student.update({
        where: { id: student.id },
        data: {
          lockedUntil: new Date(Date.now() + 15 * 60 * 1000),
        },
      });
      throw new UnauthorizedException('登入嘗試次數過多，請 15 分鐘後再試');
    }

    await this.prisma.student.update({
      where: { id: student.id },
      data: { loginAttempts: 0, lockedUntil: null },
    });

    const accessToken = this.jwtService.sign(
      { sub: student.id, studentId: student.studentId, role: 'student', type: 'student' },
      { expiresIn: process.env.STUDENT_JWT_EXPIRES_IN || '8h' },
    );

    return { student, accessToken };
  }
  
  async requestPasswordReset(email: string) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    this.assertNotRateLimited(normalizedEmail, this.passwordResetFailures);
    const teacher = await this.prisma.teacher.findUnique({ where: { email: normalizedEmail } });
    if (!teacher) {
      this.recordFailure(normalizedEmail, this.passwordResetFailures);
      return { message: '若此電子郵件存在，6 位數驗證碼將會寄出' };
    }

    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expires = new Date(Date.now() + 10 * 60 * 1000);

    await this.prisma.teacher.update({
      where: { id: teacher.id },
      data: {
        resetPasswordToken: code,
        resetPasswordExpires: expires,
      },
    });

    await this.sendPasswordResetEmail(normalizedEmail, teacher.name, code);

    this.clearFailure(normalizedEmail, this.passwordResetFailures);
    return { message: '若此電子郵件存在，6 位數驗證碼將會寄出' };
  }

  private async sendPasswordResetEmail(email: string, name: string, code: string) {
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = String(process.env.SMTP_SECURE || 'true').toLowerCase() === 'true';
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const fromName = process.env.MAIL_FROM_NAME || 'NCYU Language Center AI English Write';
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
          <h2 style="margin: 0 0 12px;">NCYU Language Center AI English Write</h2>
          <p>您好 ${name || ''}：</p>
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
    const teacher = await this.prisma.teacher.findFirst({
      where: {
        email: normalizedEmail,
        resetPasswordToken: code,
        resetPasswordExpires: { gt: new Date() },
      },
    });

    if (!teacher) {
      this.recordFailure(normalizedEmail, this.passwordResetFailures);
      throw new BadRequestException('驗證碼無效或已過期');
    }

    const passwordHash = await this.hashPassword(newPassword);

    await this.prisma.teacher.update({
      where: { id: teacher.id },
      data: {
        passwordHash,
        resetPasswordToken: null,
        resetPasswordExpires: null,
      },
    });

    this.clearFailure(normalizedEmail, this.passwordResetFailures);
    return { message: '密碼重設成功，請重新登入' };
  }
}
