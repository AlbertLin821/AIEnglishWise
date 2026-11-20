import { Module } from '@nestjs/common';

import { ExamsController } from './exams.controller.js';
import { ExamsService } from './exams.service.js';
import { SessionsService } from './sessions.service.js';
import { SessionsController } from './sessions.controller.js';

@Module({
  controllers: [ExamsController, SessionsController],
  providers: [ExamsService, SessionsService],
})
export class ExamsModule {}
