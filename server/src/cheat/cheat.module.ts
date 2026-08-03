import { Module } from '@nestjs/common';
import { CheatService } from './cheat.service';
import { CheatGateway } from './cheat.gateway';
import { CheatController } from './cheat.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [CheatController],
  providers: [CheatService, CheatGateway],
  exports: [CheatService],
})
export class CheatModule {}
