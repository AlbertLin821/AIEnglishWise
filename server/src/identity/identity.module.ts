import { Module } from '@nestjs/common';

import { InternalKeyGuard } from './internal-key.guard';
import { InternalRosterController } from './internal-roster.controller';
import { InternalRosterService } from './internal-roster.service';

@Module({
  controllers: [InternalRosterController],
  providers: [InternalRosterService, InternalKeyGuard],
})
export class IdentityModule {}
