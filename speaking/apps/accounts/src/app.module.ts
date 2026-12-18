import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthModule } from './auth/auth.module.js';
import { validateEnv } from './config/env.js';
import { HealthController } from './health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RosterModule } from './roster/roster.module.js';
import { StaffModule } from './staff/staff.module.js';
import { SyncModule } from './sync/sync.module.js';

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      cache: true,
      validate: (raw) => validateEnv(raw),
    }),
    PrismaModule,
    AuthModule,
    SyncModule,
    RosterModule,
    StaffModule,
  ],
})
export class AppModule {}
