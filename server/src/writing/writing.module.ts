import { Module, forwardRef } from '@nestjs/common';
import { WritingPracticeController } from './writing-practice.controller';
import { WritingPracticeService } from './writing-practice.service';
import { ScoringModule } from '../scoring/scoring.module';

@Module({
  imports: [forwardRef(() => ScoringModule)],
  controllers: [WritingPracticeController],
  providers: [WritingPracticeService],
  exports: [WritingPracticeService],
})
export class WritingModule {}
