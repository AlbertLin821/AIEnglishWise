import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { HttpPlatformClient, PLATFORM_CLIENT } from './platform-client.js';
import { PusherService } from './pusher.js';
import { SyncController } from './sync.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [SyncController],
  providers: [PusherService, { provide: PLATFORM_CLIENT, useClass: HttpPlatformClient }],
  exports: [PusherService],
})
export class SyncModule {}
