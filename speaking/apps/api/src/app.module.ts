import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { validateEnv } from './config/env.js';
import { AiModule } from './ai/ai.module.js';
import { AttemptsModule } from './attempts/attempts.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ExamsModule } from './exams/exams.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { QueueModule } from './queue/queue.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { RecordingsModule } from './recordings/recordings.module.js';
import { SpeakingQueueModule } from './queue/speaking-queue.module.js';
import { StorageModule } from './storage/storage.module.js';
import { UsersModule } from './users/users.module.js';
import { TeachingModule } from './users/teaching.module.js';
import { LearningMaterialsModule } from './exams/learning-materials.module.js';
import { TaskDraftModule } from './exams/task-draft.module.js';
import { PracticeScaffoldsModule } from './exams/practice-scaffolds.module.js';
import { TaskAssetsModule } from './exams/task-assets.module.js';
import { BankManagementModule } from './exams/bank-management.module.js';
import { DiscussionsModule } from './attempts/discussions.controller.js';
import { AttemptAiModule } from './attempts/attempt-ai.module.js';
import { OutcomesModule } from './outcomes/outcomes.module.js';
import { IdentityModule } from './identity/identity.module.js';

import { AdaptiveController } from './adaptive.controller.js';
@Module({
  controllers: [AdaptiveController],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      cache: true,
      validate: (raw) => validateEnv(raw),
    }),
    PrismaModule,
    StorageModule,
    AiModule,
    SpeakingQueueModule,
    AuthModule,
    IdentityModule,
    UsersModule,
    TeachingModule,
    OutcomesModule,
    LearningMaterialsModule,
    TaskDraftModule,
    PracticeScaffoldsModule,
    TaskAssetsModule,
    BankManagementModule,
    ExamsModule,
    AttemptsModule,
    DiscussionsModule,
    AttemptAiModule,
    RecordingsModule,
    QueueModule,
    HealthModule,
    RealtimeModule,
  ],
})
export class AppModule {}
