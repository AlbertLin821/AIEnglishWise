import { Controller, Get, Header, Param, ParseIntPipe, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import { OutcomesService } from './outcomes.service';

const optionalId = (value?: string) => (value === undefined || value === '' ? undefined : Number.parseInt(value, 10) || undefined);

/** Learning outcomes for staff: the school > teacher > class > practice dashboard and the class report of one practice. */
@Controller('api/writing/outcomes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'teacher')
export class OutcomesController {
  constructor(private outcomes: OutcomesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  dashboard(@Request() req: any) {
    return this.outcomes.dashboard(req.user);
  }

  @Get('classes/:classId/exams/:examId/report')
  @Header('Cache-Control', 'private, no-store')
  report(@Param('classId', ParseIntPipe) classId: number, @Param('examId', ParseIntPipe) examId: number, @Query('questionId') questionId: string | undefined, @Request() req: any) {
    return this.outcomes.classReport(req.user, examId, classId, optionalId(questionId));
  }

  @Get('classes/:classId/exams/:examId/insights')
  @Header('Cache-Control', 'private, no-store')
  insights(@Param('classId', ParseIntPipe) classId: number, @Param('examId', ParseIntPipe) examId: number, @Query('questionId') questionId: string | undefined, @Request() req: any) {
    return this.outcomes.classInsights(req.user, examId, classId, optionalId(questionId));
  }
}
