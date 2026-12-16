import { Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { SCAFFOLD_CRITERIA, openScaffolds, scaffoldRows, type ScaffoldCriterion, type ScaffoldRow } from '@speakingwise/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { resolveLocale, toPrismaLocale } from '../common/locale.js';
import { readTeachingAiSettings } from '../ai/teaching-settings.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readableBanks, type BankActor } from './bank-access.js';

export type ScaffoldState = {
  preTest: boolean;
  threshold: number;
  previous: { taskId: string; title: string; rows: ScaffoldRow[] } | null;
  scaffolds: { key: ScaffoldCriterion; text: string; score: number | null }[];
};

/**
 * A speaking practice set is its tasks in order. The first is the pre-test (no hints, no AI advice);
 * each later task opens the teacher's scaffold for every criterion the student's latest scored
 * practice answer to the previous task left below the threshold.
 */
@Injectable()
export class PracticeScaffoldsService {
  constructor(private readonly db: PrismaService) {}

  /** True when the task opens its practice set. */
  async isPreTest(taskId: string) {
    const task = await this.db.task.findUnique({ where: { id: taskId }, select: { examId: true, order: true } });
    if (!task) return false;
    return !await this.db.task.findFirst({ where: { examId: task.examId, OR: [{ order: { lt: task.order } }, { order: task.order, id: { lt: taskId } }] }, select: { id: true } });
  }

  async state(actor: BankActor, taskId: string, locale: string | undefined): Promise<ScaffoldState> {
    const task = await this.db.task.findFirst({ where: { id: taskId, exam: { archivedAt: null, AND: [readableBanks(actor)] } }, include: { hints: true } });
    if (!task) throw new NotFoundException({ message: 'Task not found' });
    const threshold = readTeachingAiSettings(task.aiSettings).scaffoldThreshold;
    const previousTask = await this.db.task.findFirst({
      where: { examId: task.examId, OR: [{ order: { lt: task.order } }, { order: task.order, id: { lt: task.id } }] },
      orderBy: [{ order: 'desc' }, { id: 'desc' }], select: { id: true, title: true },
    });
    if (!previousTask) return { preTest: true, threshold, previous: null, scaffolds: [] };
    const attempt = await this.db.attempt.findFirst({
      where: { userId: actor.id, taskId: previousTask.id, mode: 'PRACTICE', score: { isNot: null } },
      orderBy: { startedAt: 'desc' }, select: { score: { select: { details: true } } },
    });
    const rows = attempt?.score ? scaffoldRows(attempt.score.details) : null;
    const wanted = toPrismaLocale(resolveLocale(locale));
    const text = (key: ScaffoldCriterion) => {
      const level = SCAFFOLD_CRITERIA.indexOf(key) + 1;
      return (task.hints.find(h => h.level === level && h.locale === wanted) ?? task.hints.find(h => h.level === level && h.locale === 'EN') ?? task.hints.find(h => h.level === level))?.text.trim();
    };
    // Only the earned scaffolds leave the server; the rest of the teacher's text stays hidden.
    const scaffolds = openScaffolds(rows, threshold).flatMap(key => {
      const value = text(key);
      return value ? [{ key, text: value, score: rows?.find(row => row.key === key)?.score ?? null }] : [];
    });
    return { preTest: false, threshold, previous: rows ? { taskId: previousTask.id, title: previousTask.title, rows } : null, scaffolds };
  }
}

@Controller('exams/tasks')
@UseGuards(JwtAuthGuard)
export class PracticeScaffoldsController {
  constructor(private readonly scaffolds: PracticeScaffoldsService) {}
  @Get(':taskId/scaffolds')
  state(@CurrentUser() actor: BankActor, @Param('taskId', ParseUUIDPipe) taskId: string, @Query('locale') locale?: string) {
    return this.scaffolds.state(actor, taskId, locale);
  }
}

@Module({ controllers: [PracticeScaffoldsController], providers: [PracticeScaffoldsService], exports: [PracticeScaffoldsService] })
export class PracticeScaffoldsModule {}
