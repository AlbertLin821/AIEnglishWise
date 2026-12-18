import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AUTH_CONFIG, AuthService, MAIL_SENDER } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { AdminGuard, JwtGuard } from './jwt.guard.js';
import { loadKeys } from './keys.js';
import { SmtpMailSender } from './mail.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtGuard,
    AdminGuard,
    { provide: MAIL_SENDER, useClass: SmtpMailSender },
    {
      provide: AUTH_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...loadKeys({
          ACCOUNTS_JWT_PRIVATE_KEY: config.getOrThrow<string>('ACCOUNTS_JWT_PRIVATE_KEY'),
          ACCOUNTS_JWT_PUBLIC_KEY: config.getOrThrow<string>('ACCOUNTS_JWT_PUBLIC_KEY'),
        }),
        codeSecret: config.getOrThrow<string>('ACCOUNTS_INTERNAL_KEY'),
      }),
    },
  ],
  exports: [AuthService, JwtGuard, AdminGuard, AUTH_CONFIG],
})
export class AuthModule {}
