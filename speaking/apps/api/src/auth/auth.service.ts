import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';

import type { AuthUser } from '@speakingwise/shared';

import { PrismaService } from '../prisma/prisma.service.js';

// Sign-in, refresh and registration moved to the account center; only legacy cookie cleanup remains here.
export const REFRESH_COOKIE_NAME = 'sw_refresh';

type UserRow = {
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  id: string;
  email: string;
  name: string;
  locale: string;
  level: string | null;
};

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /** Revokes a legacy refresh token left in the browser from before the account center. */
  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken || typeof rawToken !== 'string') return;

    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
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
