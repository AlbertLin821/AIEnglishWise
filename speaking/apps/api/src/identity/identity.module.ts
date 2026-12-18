import { Module } from '@nestjs/common';

import { InternalKeyGuard } from './internal-key.guard.js';
import { InternalRosterController } from './internal-roster.controller.js';
import { InternalRosterService } from './internal-roster.service.js';

@Module({
  controllers: [InternalRosterController],
  providers: [InternalRosterService, InternalKeyGuard],
})
export class IdentityModule {}
