import {verifyLogin} from './verify-login.js';
import { ForbiddenException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';



import type { AuthSession, AuthUser, LoginInput, RegisterInput } from '@speakingwise/shared';

import { PrismaService } from '../prisma/prisma.service.js';

export const REFRESH_COOKIE_NAME = 'sw_refresh';

type UserRow = {
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  authVersion: number;
  locale: string;
  level: string | null;
};

/** access token 放回應主體，refresh token 只以 HttpOnly cookie 下發。 */
export interface IssuedSession {
  session: AuthSession;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly loginFailures = new Map<string, { count: number; startedAt: number; version: number }>();
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(input: RegisterInput): Promise<IssuedSession> {
    void input;
    throw new ForbiddenException({ message: 'Accounts must be created by an administrator or assigned teacher' });
  }

  async switchAdmin(authorization?: string) {
    if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) throw new UnauthorizedException();
    const response = await fetch('http://writing-api:3000/api/teachers/me', {
      headers: { Authorization: authorization }, redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new UnauthorizedException();
    const source = await response.json() as { role?: unknown; email?: unknown } | null;
    if (source?.role !== 'admin' || typeof source.email !== 'string') throw new ForbiddenException();
    const sourceAlias = process.env.WRITING_SWITCH_ADMIN_EMAIL ?? (process.env.NODE_ENV === 'development' ? 'admin@writing.outwise.local' : undefined);
    const targetAlias = process.env.SPEAKING_SWITCH_ADMIN_EMAIL ?? (process.env.NODE_ENV === 'development' ? 'admin@speaking.outwise.local' : undefined);
    const email = sourceAlias && targetAlias && source.email === sourceAlias ? targetAlias : source.email;
    const user = await this.prisma.user.findFirst({ where: { email, role: 'ADMIN', deletedAt: null } });
    if (!user) throw new ForbiddenException();
    return this.issueSession(user);
  }

  async login(input: LoginInput): Promise<IssuedSession> {
    const user = await this.prisma.user.findFirst({ where: { email: input.email, deletedAt: null } });
    const now = Date.now();
    const version = user?.authVersion ?? 0;
    const previous = this.loginFailures.get(input.email);
    const failure = previous && previous.version === version && now - previous.startedAt < 15 * 60_000 ? previous : undefined;
    if (failure && failure.count >= 10) throw new HttpException('Too many sign-in attempts. Try again later', 429);

    // 不區分「帳號不存在」與「密碼錯誤」，避免洩漏哪些 email 已註冊
    if (!user || !(await verifyLogin(input.password, user.passwordHash))) {
      if (this.loginFailures.size > 10_000) this.loginFailures.clear();
      this.loginFailures.set(input.email, { count: (failure?.count ?? 0) + 1, startedAt: failure?.startedAt ?? now, version });
      throw new UnauthorizedException({ message: 'Invalid credentials' });
    }
    this.loginFailures.delete(input.email);
    return this.issueSession(user);
  }

  /** 換發新的 access token 與 refresh token，並作廢舊的 refresh token。 */
  async refresh(rawToken: string | undefined): Promise<IssuedSession | null> {
    // 沒有帶 cookie 代表只是訪客，不是錯誤
    if (!rawToken) {
      return null;
    }
    if (typeof rawToken !== 'string') throw new UnauthorizedException('Invalid refresh token');

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { user: true },
    });

    if (!stored || stored.user.deletedAt || stored.revokedAt !== null || stored.expiresAt.getTime() <= Date.now() || stored.authVersion !== stored.user.authVersion) {
      throw new UnauthorizedException({ message: 'Invalid refresh token' });
    }

    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!claimed.count) throw new UnauthorizedException({ message: 'Invalid refresh token' });

    return this.issueSession(stored.user);
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken || typeof rawToken !== 'string') return;

    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueSession(user: UserRow): Promise<IssuedSession> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, authVersion: user.authVersion });

    const rawRefreshToken = randomBytes(48).toString('hex');
    const ttlDays = this.config.get<number>('JWT_REFRESH_TTL_DAYS', 30);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawRefreshToken),
        authVersion: user.authVersion,
        expiresAt: new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000),
      },
    });

    return {
      session: {
        user: toAuthUser(user),
        accessToken,
        expiresIn: this.config.get<number>('JWT_ACCESS_TTL_SECONDS', 900),
      },
      refreshToken: rawRefreshToken,
    };
  }
}

export function toAuthUser(user: UserRow): AuthUser {
  return {
    role: user.role,
    id: user.id,
    email: user.email,
    name: user.name,
    locale: user.locale,
    level: user.level,
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
