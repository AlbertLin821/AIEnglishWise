import { PracticeActivitiesService } from './practice-activities.service';
import { Module, forwardRef } from '@nestjs/common';
import { WritingPracticeController } from './writing-practice.controller';
import { WritingPracticeService } from './writing-practice.service';
import { ScoringModule } from '../scoring/scoring.module';
import { RevisionAnalysisController } from './revision-analysis.controller';
import { RevisionAnalysisService } from './revision-analysis.service';
import { RevisionAnalysisProvider } from './revision-analysis.provider';

@Module({
  imports: [forwardRef(() => ScoringModule)],
  controllers: [WritingPracticeController, RevisionAnalysisController],
  providers: [WritingPracticeService, PracticeActivitiesService, RevisionAnalysisService, RevisionAnalysisProvider],
  exports: [WritingPracticeService],
})
export class WritingModule {}
