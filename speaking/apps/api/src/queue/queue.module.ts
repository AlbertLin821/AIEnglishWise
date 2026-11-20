import { Module } from '@nestjs/common';

import { RealtimeModule } from '../realtime/realtime.module.js';
import { ScoringProcessor } from './scoring.processor.js';

@Module({
  imports: [RealtimeModule],
  providers: [ScoringProcessor],
})
export class QueueModule {}
