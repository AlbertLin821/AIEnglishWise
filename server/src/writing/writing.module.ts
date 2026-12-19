import { PracticeActivitiesService } from './practice-activities.service';
import { Module, forwardRef } from '@nestjs/common';
import { WritingPracticeController } from './writing-practice.controller';
import { WritingPracticeService } from './writing-practice.service';
import { ScoringModule } from '../scoring/scoring.module';
import { RevisionAnalysisController } from './revision-analysis.controller';
import { RevisionAnalysisService } from './revision-analysis.service';
import { RevisionAnalysisProvider } from './revision-analysis.provider';
import { OutcomesController } from './outcomes.controller';
import { OutcomesService } from './outcomes.service';
import { CorpusController, CorpusStudentController } from './corpus/corpus.controller';
import { CorpusService } from './corpus/corpus.service';

@Module({
  imports: [forwardRef(() => ScoringModule)],
  controllers: [WritingPracticeController, RevisionAnalysisController, OutcomesController, CorpusController, CorpusStudentController],
  providers: [WritingPracticeService, PracticeActivitiesService, RevisionAnalysisService, RevisionAnalysisProvider, OutcomesService, CorpusService],
  exports: [WritingPracticeService],
})
export class WritingModule {}
