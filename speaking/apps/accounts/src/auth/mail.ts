import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

import type { MailSender } from './auth.service.js';

/** Same SMTP settings and wording as the speaking api's account-security mailer. */
@Injectable()
export class SmtpMailSender implements MailSender {
  constructor(private readonly config: ConfigService) {}

  async sendResetCode(email: string, code: string): Promise<void> {
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');
    if (!user || !pass) throw new Error('Mail transport is not configured');
    const transporter = nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST', 'smtp.gmail.com'),
      port: this.config.get<number>('SMTP_PORT') ?? 465,
      secure: this.config.get<boolean>('SMTP_SECURE') ?? true,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    await transporter.sendMail({
      from: { name: 'AIEnglishWise', address: this.config.get<string>('MAIL_FROM_EMAIL')?.trim() || user },
      to: email,
      subject: 'AIEnglishWise password reset code',
      text: `Your verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this message.`,
    });
  }
}
