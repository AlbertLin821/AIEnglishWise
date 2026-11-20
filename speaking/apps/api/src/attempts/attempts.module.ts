import { Module } from '@nestjs/common';

import { AttemptsController } from './attempts.controller.js';
import { AttemptsService } from './attempts.service.js';
import { RecordingRunsService } from './recording-runs.service.js';
import { RecordingRunsController } from './recording-runs.controller.js';

@Module({
  controllers: [AttemptsController, RecordingRunsController],
  providers: [AttemptsService, RecordingRunsService],
  exports: [AttemptsService],
})
export class AttemptsModule {}
