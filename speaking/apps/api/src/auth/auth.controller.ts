import { Headers, Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';

import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from '@speakingwise/shared';

import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { AuthService, REFRESH_COOKIE_NAME } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post('admin-switch')
  @HttpCode(200)
  async switchAdmin(@Headers('authorization') authorization: string, @Res({ passthrough: true }) response: Response) {
    const { session, refreshToken } = await this.auth.switchAdmin(authorization);
    this.setRefreshCookie(response, refreshToken);
    return session;
  }

  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { session, refreshToken } = await this.auth.register(body);
    this.setRefreshCookie(response, refreshToken);
    return session;
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { session, refreshToken } = await this.auth.login(body);
    this.setRefreshCookie(response, refreshToken);
    return session;
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const presented = request.cookies?.[REFRESH_COOKIE_NAME];
    const issued = await this.auth.refresh(presented);

    // 訪客沒有 cookie 時回 204，不當成錯誤
    if (!issued) {
      response.status(204);
      return undefined;
    }

    const { session, refreshToken } = issued;
    this.setRefreshCookie(response, refreshToken);
    return session;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.cookies?.[REFRESH_COOKIE_NAME]);
    response.clearCookie(REFRESH_COOKIE_NAME, this.cookieOptions());
  }

  private setRefreshCookie(response: Response, token: string) {
    const options = this.cookieOptions();
    response.cookie(REFRESH_COOKIE_NAME, token, { ...options, maxAge: options.maxAge });
  }

  private cookieOptions() {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    const domain = this.config.get<string>('COOKIE_DOMAIN');
    const ttlDays = this.config.get<number>('JWT_REFRESH_TTL_DAYS', 30);

    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: isProduction,
      path: '/speaking/api/auth',
      ...(domain ? { domain } : {}),
      maxAge: ttlDays * 24 * 60 * 60 * 1000,
    };
  }
}
