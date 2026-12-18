import { Module } from '@nestjs/common';

import { RealtimeModule } from '../realtime/realtime.module.js';
import { ScoringProcessor } from './scoring.processor.js';

@Module({
  imports: [RealtimeModule],
  providers: process.env.GRADING_ROLE === 'api' ? [] : [ScoringProcessor],
})
export class QueueModule {}
