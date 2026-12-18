import { Body, Controller, Get, Header, Param, ParseIntPipe, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { Scores } from './toolkit';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import { SessionClassOpenGuard } from '../identity/class-platform';
import { WritingPracticeService } from './writing-practice.service';
import { PracticeActivitiesService } from './practice-activities.service';
import { parseRunSelection } from '../exams/run-selection';

class PracticeWritingBodyDto {
  @IsString()
  content: string;
}

class DecisionBody {
  @IsString() @MaxLength(1500) reason: string;
  @IsOptional() @IsObject() scores?: Scores;
}

class PracticeRevisionBodyDto extends PracticeWritingBodyDto {
  @IsUUID()
  requestId: string;
}

@Controller('api/writing')
export class WritingPracticeController {
  constructor(private writingPracticeService: WritingPracticeService, private activities: PracticeActivitiesService) {}

  @Get('sessions/:sessionId/activities')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  activityState(@Param('sessionId', ParseIntPipe) sessionId: number, @Request() req: any) {
    return this.activities.activities(sessionId, req.user.id);
  }

  @Get('practice/scaffold-history')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  myScaffoldHistory(@Request() req: any) {
    return this.activities.scaffoldHistory(req.user.id);
  }

  @Get('students/:studentId/scaffold-history')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  studentScaffoldHistory(@Param('studentId', ParseIntPipe) studentId: number, @Request() req: any) {
    return this.activities.teacherScaffoldHistory(req.user, studentId);
  }

  @Get('sessions/:sessionId/activities/review')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  activityReview(@Param('sessionId', ParseIntPipe) sessionId: number, @Request() req: any) {
    return this.activities.review(sessionId, req.user);
  }

  @Post('sessions/:sessionId/questions/:questionId/activity')
  @UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)
  @Roles('student')
  completeActivity(@Param('sessionId', ParseIntPipe) sessionId: number, @Param('questionId', ParseIntPipe) questionId: number, @Body() dto: PracticeWritingBodyDto, @Request() req: any) {
    return this.activities.complete(sessionId, req.user.id, questionId, dto.content);
  }

  @Post('sessions/:sessionId/questions/:questionId/activity/preview')
  @UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)
  @Roles('student')
  preview(@Param('sessionId', ParseIntPipe) sessionId:number,@Param('questionId', ParseIntPipe) questionId:number,@Request() req:any) {
    return this.activities.preview(sessionId,req.user.id,questionId);
  }

  @Post('sessions/:sessionId/questions/:questionId/activity/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin','teacher')
  decide(@Param('sessionId', ParseIntPipe) sessionId:number,@Param('questionId', ParseIntPipe) questionId:number,@Body() body:DecisionBody,@Request() req:any) {
    return this.activities.decide(sessionId,req.user,questionId,body.reason,body.scores);
  }

  @Get('sessions/:sessionId/questions/:questionId/versions')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  versions(@Param('sessionId', ParseIntPipe) sessionId: number, @Param('questionId', ParseIntPipe) questionId: number, @Query('cursor') cursor: string | undefined, @Request() req: any) {
    return this.writingPracticeService.versions(sessionId, questionId, req.user, cursor);
  }

  @Post('sessions/:sessionId/questions/:questionId/ai-revision')
  @UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)
  @Roles('student')
  aiRevision(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Param('questionId', ParseIntPipe) questionId: number,
    @Body() dto: PracticeRevisionBodyDto,
    @Request() req: any,
  ) {
    return this.writingPracticeService.aiRevision(
      sessionId,
      req.user.id,
      questionId,
      dto.content,
      dto.requestId,
    );
  }

  @Get('sessions/:sessionId/questions/:questionId/ai-revisions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  revisionState(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Param('questionId', ParseIntPipe) questionId: number,
    @Request() req: any,
  ) {
    return this.writingPracticeService.revisionState(sessionId, req.user.id, questionId);
  }

  @Post('sessions/:sessionId/ai-usage/:usageLogId/adopt')
  @UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)
  @Roles('student')
  adoptSuggestion(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Param('usageLogId', ParseIntPipe) usageLogId: number,
    @Request() req: any,
  ) {
    return this.writingPracticeService.adoptSuggestion(
      sessionId,
      req.user.id,
      usageLogId,
    );
  }

  @Post('sessions/:sessionId/questions/:questionId/ai-score')
  @UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)
  @Roles('student')
  aiScore(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Param('questionId', ParseIntPipe) questionId: number,
    @Body() dto: PracticeWritingBodyDto,
    @Request() req: any,
  ) {
    return this.writingPracticeService.aiScore(
      sessionId,
      req.user.id,
      questionId,
      dto.content,
    );
  }

  @Get('students/:studentId/exams/:examId/metrics')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  getMetrics(
    @Param('studentId', ParseIntPipe) studentId: number,
    @Param('examId', ParseIntPipe) examId: number,
    @Request() req: any,
  ) {
    return this.writingPracticeService.getWritingMetrics(studentId, examId, req.user);
  }

  @Get('students/:studentId/exams/:examId/metrics/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  async exportMetrics(
    @Param('studentId', ParseIntPipe) studentId: number,
    @Param('examId', ParseIntPipe) examId: number,
    @Request() req: any,
    @Res() res: Response,
  ) {
    const csv = await this.writingPracticeService.exportWritingMetricsCsv(
      studentId,
      examId,
      req.user,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="writing-metrics-${studentId}-${examId}.csv"`,
    );
    res.send(`\uFEFF${csv}`);
  }

  @Get('exams/:examId/metrics/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  async exportExamMetrics(
    @Param('examId', ParseIntPipe) examId: number,
    @Query('classId') classIdRaw: string | undefined,
    @Query('date') date: string | undefined,
    @Query('history') history: string | undefined,
    @Query('attemptNo') attemptNo: string | undefined,
    @Request() req: any,
    @Res() res: Response,
  ) {
    const classId =
      classIdRaw !== undefined && classIdRaw !== '' && Number.isFinite(Number(classIdRaw))
        ? Number(classIdRaw)
        : null;
    const csv = await this.writingPracticeService.exportExamWritingMetricsCsv(
      examId,
      req.user,
      classId,
      date,
      parseRunSelection(history, attemptNo),
    );
    const suffix = classId ? `-class${classId}` : '';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="writing-metrics-exam${examId}${suffix}.csv"`,
    );
    res.send(`\uFEFF${csv}`);
  }

  @Get('exams/:examId/raw-log/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  async exportExamRawLog(
    @Param('examId', ParseIntPipe) examId: number,
    @Query('classId') classIdRaw: string | undefined,
    @Query('date') date: string | undefined,
    @Query('history') history: string | undefined,
    @Query('attemptNo') attemptNo: string | undefined,
    @Request() req: any,
    @Res() res: Response,
  ) {
    const classId =
      classIdRaw !== undefined && classIdRaw !== '' && Number.isFinite(Number(classIdRaw))
        ? Number(classIdRaw)
        : null;
    const csv = await this.writingPracticeService.exportExamWritingRawLogCsv(
      examId,
      req.user,
      classId,
      date,
      parseRunSelection(history, attemptNo),
    );
    const suffix = classId ? `-class${classId}` : '';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="writing-raw-log-exam${examId}${suffix}.csv"`,
    );
    res.send(`\uFEFF${csv}`);
  }
}
