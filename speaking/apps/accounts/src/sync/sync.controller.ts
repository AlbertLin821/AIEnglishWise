import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { AdminGuard, JwtGuard } from '../auth/jwt.guard.js';
import { enqueueAll } from './outbox.js';

@Controller('sync')
@UseGuards(JwtGuard, AdminGuard)
export class SyncController {
  constructor(private readonly db: PrismaService) {}

  @Post('resync')
  @HttpCode(200)
  resync() {
    return this.db.$transaction((tx) => enqueueAll(tx), { timeout: 60_000 });
  }

  @Get('status')
  async status() {
    const [pending, failing] = await Promise.all([
      this.db.syncJob.count({ where: { doneAt: null } }),
      this.db.syncJob.findMany({
        where: { doneAt: null, attempts: { gt: 0 } },
        orderBy: { id: 'asc' },
        take: 200,
      }),
    ]);
    return {
      pending,
      failing: failing.map((j) => ({ platform: j.platform, kind: j.kind, refId: j.refId, lastError: j.lastError })),
    };
  }
}
