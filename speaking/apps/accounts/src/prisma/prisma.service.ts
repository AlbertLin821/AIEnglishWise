import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

// The client is generated into src/generated so it cannot overwrite the
// speaking api's @prisma/client, which pnpm shares between workspace packages.
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
