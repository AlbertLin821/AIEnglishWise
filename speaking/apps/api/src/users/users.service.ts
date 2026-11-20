import { Injectable, NotFoundException } from '@nestjs/common';

import type { AuthUser, UpdateProfileInput } from '@speakingwise/shared';

import { PrismaService } from '../prisma/prisma.service.js';
import { toAuthUser } from '../auth/auth.service.js';
import { toPrismaLocale } from '../common/locale.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id } });

    if (!user) {
      throw new NotFoundException({ message: 'User not found' });
    }

    return toAuthUser(user);
  }

  async update(id: string, input: UpdateProfileInput): Promise<AuthUser> {
    const user = await this.prisma.user.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.locale !== undefined ? { locale: toPrismaLocale(input.locale) } : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
      },
    });

    return toAuthUser(user);
  }
}
