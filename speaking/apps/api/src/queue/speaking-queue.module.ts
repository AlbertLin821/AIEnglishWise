import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { createHash } from 'node:crypto';

import { SPEAKING_SCORING_QUEUE } from '../recordings/recordings.service.js';

/**
 * BullMQ 的佇列註冊放在這裡，讓錄影上傳與評分 worker 共用同一個 queue。
 */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const database = new URL(config.getOrThrow<string>('DATABASE_URL'));
        return ({
        // Isolate databases and the legacy deployment that used BullMQ's default prefix.
        prefix: config.get<string>('QUEUE_PREFIX') || `outwise-v2-${createHash('sha256').update(database.host + database.pathname).digest('hex').slice(0, 12)}`,
        connection: {
          url: config.get<string>('REDIS_URL', 'redis://localhost:6379'),
          maxRetriesPerRequest: null,
        },
        });
      },
    }),
    BullModule.registerQueue({ name: SPEAKING_SCORING_QUEUE }),
  ],
  exports: [BullModule],
})
export class SpeakingQueueModule {}
