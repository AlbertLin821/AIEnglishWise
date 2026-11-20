import { Module } from '@nestjs/common';
import { QuestionsService } from './questions.service';
import { QuestionsController } from './questions.controller';
import { QuestionLearningMaterialController } from './learning-material.controller';
import { QuestionImageController } from './question-image.controller';

@Module({
  controllers: [QuestionsController, QuestionLearningMaterialController, QuestionImageController],
  providers: [QuestionsService],
  exports: [QuestionsService],
})
export class QuestionsModule {}
