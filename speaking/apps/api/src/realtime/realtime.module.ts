import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { RealtimeGateway } from './realtime.gateway.js';

@Module({
  imports: [ConfigModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
