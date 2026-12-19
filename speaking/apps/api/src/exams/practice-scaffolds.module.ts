import {
  ConflictException,
  Controller,
  Get,
  Header,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isScores } from '../toolkit.js';
import { nextQuestionGuide, speakingPreview, type Preview } from './speaking-preview.js';
import { speakWiseFromDetails, taskUnits } from '@speakingwise/shared';
import { createHash } from 'node:crypto';
import { previousTurn, speakWiseKind } from '../queue/speakwise.js';
import { publicScoreDetails, studentSpeakWise } from '../common/public-score.js';
import { DefaultValuePipe, ParseIntPipe } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readableBanks, requirePracticeWindow, type BankActor } from './bank-access.js';

@Injectable()
export class PracticeScaffoldsService {
  constructor(private readonly db: PrismaService) {}

  /** True when the task opens its practice set. */
  async isPreTest(taskId: string) {
    const task = await this.db.task.findUnique({ where: { id: taskId }, select: { examId: true, order: true } });
    if (!task) return false;
    return !(await this.db.task.findFirst({
      where: { examId: task.examId, OR: [{ order: { lt: task.order } }, { order: task.order, id: { lt: taskId } }] },
      select: { id: true },
    }));
  }

  async state(actor: BankActor, taskId: string, questionIndex = 0, requestPreview = false) {
    const task = await this.db.task.findFirst({
      where: { id: taskId, exam: { archivedAt: null, AND: [readableBanks(actor)] } },
    });
    if (!task) throw new NotFoundException('Task not found');
    if (actor.role === 'STUDENT') await requirePracticeWindow(this.db, actor.id, taskId);
    const unit = taskUnits(task).find((item) => item.index === questionIndex);
    if (!unit) throw new NotFoundException('Question not found');
    const [baseline, prior] = await Promise.all([
      this.db.speakingBaseline.findUnique({ where: { userId: actor.id }, select: { scores: true } }),
      previousTurn(this.db, { userId: actor.id, taskId, questionIndex }),
    ]);
    const { taskType, prompt, content, teacherReference } = task;
    const version = createHash('sha256')
      .update(JSON.stringify({ taskType, prompt, content, teacherReference, unit }))
      .digest('hex');
    const kind = speakWiseKind(taskType);
    const preTest = !baseline && ![1, 6].includes(kind);
    const same = prior.questionVersion === version;
    let result = same && !prior.reviewed ? studentSpeakWise(prior.result) : null;
    const canUsePrior = actor.role === 'STUDENT' && !same && baseline && ![1, 6].includes(kind);
    if (canUsePrior) {
      const previous = await this.db.attempt.findFirst({
        where: {
          userId: actor.id, mode: 'PRACTICE', status: 'SCORED', score: { isNot: null },
          OR: [
            { taskId, questionIndex: { lt: questionIndex } },
            { task: { examId: task.examId, order: { lt: task.order } } },
            { task: { examId: task.examId, order: task.order, id: { lt: taskId } } },
          ],
        },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        select: { score: { select: { details: true } }, reviews: { select: { id: true }, take: 1 } },
      });
      const guidance = speakWiseFromDetails(publicScoreDetails(previous?.score?.details));
      if (guidance?.dynamicAssessment && !previous?.reviews.length) {
        result = { version: '3.0', kind, status: 'ready', dynamicAssessment: nextQuestionGuide(kind, guidance.dynamicAssessment) };
      }
    }
    // Existing baselines can predate five-dimensional feedback.
    const plan = canUsePrior && !result && isScores(baseline.scores) ? speakingPreview(kind, baseline.scores) : null;
    if (requestPreview && !plan) throw new ConflictException('This question cannot be previewed');
    let canPreview = false;
    if (plan) {
      const key = { userId: actor.id, taskId, questionIndex, questionVersion: version };
      const where = { userId_taskId_questionIndex_questionVersion: key };
      let saved = await this.db.speakingPreview.findUnique({ where });
      if (!saved) {
        const active = await this.db.attempt.findFirst({
          where: {
            userId: actor.id,
            taskId,
            questionIndex,
            mode: 'PRACTICE',
            status: { in: ['IN_PROGRESS', 'SUBMITTED', 'SCORING'] },
          },
          select: { assessmentSnapshot: true },
        });
        canPreview = (active?.assessmentSnapshot as { questionVersion?: string } | null)?.questionVersion !== version;
        if (requestPreview) {
          if (!canPreview) throw new ConflictException('This question is already in progress');
          saved = await this.db.speakingPreview.upsert({
            where,
            update: {},
            create: { ...key, plan: plan as Prisma.InputJsonValue },
          });
          canPreview = false;
        }
      }
      if (saved) {
        const preview = saved.plan as unknown as Preview;
        result = { version: '3.0', kind, status: 'ready', student: preview.student };
      }
    }
    return { preTest, threshold: 4, previous: null, scaffolds: [], result, canPreview };
  }
}

@Controller('exams/tasks')
@UseGuards(JwtAuthGuard)
export class PracticeScaffoldsController {
  constructor(private readonly scaffolds: PracticeScaffoldsService) {}
  @Get(':taskId/scaffolds')
  @Header('Cache-Control', 'private, no-store')
  state(
    @CurrentUser() actor: BankActor,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Query('questionIndex', new DefaultValuePipe(0), ParseIntPipe) questionIndex: number,
  ) {
    return this.scaffolds.state(actor, taskId, questionIndex);
  }
  @Post(':taskId/scaffolds/preview')
  @Header('Cache-Control', 'private, no-store')
  preview(
    @CurrentUser() actor: BankActor,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Query('questionIndex', new DefaultValuePipe(0), ParseIntPipe) questionIndex: number,
  ) {
    return this.scaffolds.state(actor, taskId, questionIndex, true);
  }
}

@Module({
  controllers: [PracticeScaffoldsController],
  providers: [PracticeScaffoldsService],
  exports: [PracticeScaffoldsService],
})
export class PracticeScaffoldsModule {}
