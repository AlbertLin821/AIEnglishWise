import { BadRequestException, Body, Controller, Get, HttpCode, Post, Put, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { z } from 'zod';

import type { Actor } from '../access/rules.js';
import { AuthService, type IssuedSession, REFRESH_TTL_MS } from './auth.service.js';
import { CurrentActor } from './current-actor.decorator.js';
import { JwtGuard } from './jwt.guard.js';

export const REFRESH_COOKIE = 'aew_refresh';
export const REFRESH_COOKIE_PATH = '/accounts/api/auth';

const loginBody = z.object({ account: z.string().min(1).max(200), password: z.string().min(1).max(200) });
const changeBody = z.object({ current: z.string().min(1).max(200), next: z.string().min(1).max(200) });
const initialBody = z.object({ account: z.string().min(1).max(200), current: z.string().min(1).max(200), next: z.string().min(1).max(200) });
const loginNameBody = z.object({ loginName: z.string().max(200).nullable() });
const forgotBody = z.object({ email: z.string().min(1).max(200) });
const resetBody = z.object({ email: z.string().min(1).max(200), code: z.string().min(1).max(20), password: z.string().min(1).max(200) });

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException('Invalid request body');
  return result.data;
}

function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return undefined;
}

@Controller()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  private cookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.config.get<string>('NODE_ENV') === 'production',
      path: REFRESH_COOKIE_PATH,
    };
  }

  private respond(response: Response, session: IssuedSession) {
    response.cookie(REFRESH_COOKIE, session.refreshToken, { ...this.cookieOptions(), maxAge: REFRESH_TTL_MS });
    return { accessToken: session.accessToken, identity: session.identity };
  }

  @Post('auth/login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const input = parse(loginBody, body);
    return this.respond(response, await this.auth.login(input.account, input.password));
  }

  @Post('auth/initial-password')
  @HttpCode(200)
  async initialPassword(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const input = parse(initialBody, body);
    return this.respond(response, await this.auth.setInitialPassword(input.account, input.current, input.next));
  }

  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.respond(response, await this.auth.refresh(readCookie(request, REFRESH_COOKIE)));
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(readCookie(request, REFRESH_COOKIE));
    response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  @Get('me')
  @UseGuards(JwtGuard)
  me(@CurrentActor() actor: Actor) {
    return this.auth.me(actor.id);
  }

  @Put('me/login-name')
  @UseGuards(JwtGuard)
  setLoginName(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.auth.setLoginName(actor.id, parse(loginNameBody, body).loginName);
  }

  @Post('auth/change-password')
  @HttpCode(200)
  @UseGuards(JwtGuard)
  async changePassword(@CurrentActor() actor: Actor, @Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const input = parse(changeBody, body);
    const result = await this.auth.changePassword(actor.id, input.current, input.next);
    // Every refresh token was revoked, so the browser has to sign in again.
    response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return result;
  }

  @Post('auth/forgot')
  @HttpCode(202)
  forgot(@Body() body: unknown) {
    return this.auth.forgot(parse(forgotBody, body).email);
  }

  @Post('auth/reset')
  @HttpCode(200)
  reset(@Body() body: unknown) {
    const input = parse(resetBody, body);
    return this.auth.reset(input.email, input.code, input.password);
  }
}
