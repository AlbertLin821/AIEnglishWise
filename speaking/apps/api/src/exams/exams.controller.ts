import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { OptionalJwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { BankActor } from './bank-access.js';

import { resolveLocale } from '../common/locale.js';
import { ExamsService } from './exams.service.js';

@Controller('exams')
@UseGuards(OptionalJwtAuthGuard)
export class ExamsController {
  constructor(private readonly exams: ExamsService) {}

  @Get()
  list(@CurrentUser() actor?: BankActor) {
    return this.exams.list(actor);
  }

  @Get('materials')
  materials(@CurrentUser() actor?: BankActor, @Query('locale') locale?: string) {
    return this.exams.materials(resolveLocale(locale), actor);
  }

  @Get('tasks/:taskId')
  taskDetail(@Param('taskId') taskId: string, @Query('locale') locale?: string, @CurrentUser() actor?: BankActor) {
    return this.exams.taskDetail(taskId, resolveLocale(locale), actor);
  }
}
