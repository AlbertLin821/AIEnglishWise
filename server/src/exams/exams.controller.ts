import {
  Controller, Get, Post, Put, Delete, Param, Body, Query,
  UseGuards, Request, ParseIntPipe,
} from '@nestjs/common';
import { ExamsService } from './exams.service';
import { parseRunSelection } from './run-selection';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import { SessionClassOpenGuard } from '../identity/class-platform';
import { ValidateIf, IsNotEmpty, IsString, IsOptional, IsInt, IsDateString, IsArray, ArrayMinSize, Min, Max, IsUUID, ValidateNested, IsObject, MaxLength, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateExamDto {
  @IsOptional() @IsString() @MaxLength(120) schoolName?: string;
  @IsOptional() @IsString() @MaxLength(120) folderName?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) maxRuns?: number;
  @IsNotEmpty() @IsString() title: string;
  @IsOptional() @IsString() instructions?: string;
  @IsOptional() @IsObject() aiSettings?: Record<string, any>;
  @IsOptional() @IsObject() typeInstructions?: Record<string, { zh?: string; en?: string }>;
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  @Type(() => Number)
  classIds: number[];
  @IsOptional() @IsString() difficulty?: string;
  @IsOptional() @IsString() kind?: string;
  @ValidateIf(dto => dto.kind !== 'practice') @IsInt() timeLimit: number;
  @ValidateIf(dto => dto.kind !== 'practice') @IsDateString() startTime: string;
  @ValidateIf(dto => dto.kind !== 'practice') @IsDateString() endTime: string;
}

export class UpdateExamDto {
  @IsOptional() @IsString() @MaxLength(120) schoolName?: string;
  @IsOptional() @IsString() @MaxLength(120) folderName?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) maxRuns?: number;
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() instructions?: string;
  @IsOptional() @IsObject() aiSettings?: Record<string, any>;
  @IsOptional() @IsObject() typeInstructions?: Record<string, { zh?: string; en?: string }>;
  @IsOptional() @IsArray() @ArrayMinSize(1) @IsInt({ each: true }) @Type(() => Number) classIds?: number[];
  @IsOptional() @IsString() difficulty?: string;
  @IsOptional() @IsString() kind?: string;
  @IsOptional() @IsInt() timeLimit?: number;
  @IsOptional() @IsDateString() startTime?: string;
  @IsOptional() @IsDateString() endTime?: string;
  @IsOptional() @IsIn(['draft','published','closed']) status?: string;
}

export class StartSessionDto {
  @IsOptional() @IsInt() @Min(1) classId?: number;
  @IsOptional() @IsInt() studentId?: number;
}
export class StartRunDto extends StartSessionDto {
  @IsUUID() requestId: string;
}

class CopyExamDto {
  @IsOptional() @IsArray() @ArrayMinSize(1) @IsInt({ each: true }) @Min(1, { each: true }) classIds?: number[];
  @IsOptional() @IsString() @MaxLength(120) schoolName?: string;
  @IsOptional() @IsString() @MaxLength(120) folderName?: string;
  @IsOptional() @IsUUID() requestId?: string;
}

export class SubmitAnswerDto {
  @IsInt() questionId: number;
  @IsString() content: string;
  @IsOptional() @IsInt() @Min(0) writingDurationSeconds?: number;
  @IsOptional() @IsInt() @Min(0) timeSpentSeconds?: number;
  @IsOptional() @IsInt() @Min(0) wordCount?: number;
}

class SubmitExamAnswerDto {
  @IsInt() questionId: number;
  @IsString() content: string;
  @IsOptional() @IsInt() @Min(0) writingDurationSeconds?: number;
  @IsOptional() @IsInt() @Min(0) timeSpentSeconds?: number;
  @IsOptional() @IsInt() @Min(0) wordCount?: number;
}

class WritingTelemetryEventDto {
  @IsString() eventType: string;
  @IsOptional() @IsInt() questionId?: number;
  @IsOptional() payload?: unknown;
  @IsOptional() @IsString() createdAt?: string;
}

class WritingTelemetrySnapshotDto {
  @IsInt() questionId: number;
  @IsString() content: string;
  @IsOptional() @IsInt() @Min(0) wordCount?: number;
  @IsOptional() @IsInt() @Min(0) writingDurationSeconds?: number;
  @IsOptional() @IsString() snapshotType?: string;
  @IsOptional() @IsString() capturedAt?: string;
}

class WritingTelemetryAiUsageDto {
  @IsString() featureType: string;
  @IsOptional() @IsInt() questionId?: number;
  @IsOptional() @IsString() inputContent?: string;
  @IsOptional() @IsString() aiResponse?: string;
  @IsOptional() adopted?: boolean;
  @IsOptional() @IsString() studentTextBefore?: string;
  @IsOptional() @IsString() studentTextAfter?: string;
  @IsOptional() adoptedChanges?: unknown;
  @IsOptional() @IsString() createdAt?: string;
  @IsOptional() @IsString() adoptedAt?: string;
}

export class SubmitWritingTelemetryDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WritingTelemetryEventDto)
  events?: WritingTelemetryEventDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WritingTelemetrySnapshotDto)
  snapshots?: WritingTelemetrySnapshotDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WritingTelemetryAiUsageDto)
  aiUsages?: WritingTelemetryAiUsageDto[];
}

export class SubmitExamDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubmitExamAnswerDto)
  answers?: SubmitExamAnswerDto[];
}

@Controller('api/exams')
export class ExamsController {
  constructor(private examsService: ExamsService) {}

  // === Teacher endpoints（須為教師／管理員 JWT）===
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  findAll(
    @Request() req: any,
    @Query('classId') classId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.examsService.findAll(
      req.user,
      classId ? parseInt(classId) : undefined,
      page ? parseInt(page) : undefined,
      limit ? parseInt(limit) : undefined,
    );
  }

  @Get('options')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  findOptions(
    @Request() req: any,
    @Query('classId') classId?: string,
  ) {
    return this.examsService.findOptions(
      req.user,
      classId ? parseInt(classId, 10) : undefined,
    );
  }

  /** 須置於 :id 之前，避免 results 被當成數字 id */
  @Get('results')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  getResultsByQuery(
    @Request() req: any,
    @Query('classId') classId?: string,
    @Query('examId') examId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('date') date?: string,
    @Query('history') history?: string,
    @Query('attemptNo') attemptNo?: string,
  ) {
    return this.examsService.getResults(
      req.user,
      classId ? parseInt(classId, 10) : undefined,
      examId ? parseInt(examId, 10) : undefined,
      page ? parseInt(page, 10) : undefined,
      limit ? parseInt(limit, 10) : undefined,
      date,
      parseRunSelection(history, attemptNo),
    );
  }

  @Get('results/:classId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  getResults(
    @Request() req: any,
    @Param('classId', ParseIntPipe) classId: number,
    @Query('examId') examId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.examsService.getResults(
      req.user,
      classId,
      examId ? parseInt(examId) : undefined,
      page ? parseInt(page) : undefined,
      limit ? parseInt(limit) : undefined,
    );
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  findOne(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.findById(id, req.user);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  create(@Body() dto: CreateExamDto, @Request() req: any) {
    return this.examsService.create({ ...dto, createdBy: req.user.id }, req.user);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateExamDto, @Request() req: any) {
    return this.examsService.update(id, dto, req.user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  delete(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.delete(id, req.user);
  }

  @Post(':id/publish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  publish(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.publish(id, req.user);
  }

  @Post(':id/unpublish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  unpublish(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.unpublish(id, req.user);
  }

  @Post(':id/copy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  copy(@Param('id', ParseIntPipe) id: number, @Request() req: any, @Body() body: CopyExamDto) {
    return this.examsService.copy(id, req.user, body);
  }

  // === Student endpoints（學生 JWT + 後端 ownership 檢查）===
  @Post(':id/runs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  startRun(@Param('id', ParseIntPipe) examId: number, @Request() req: any, @Body() body: StartRunDto) {
    return this.examsService.startNewRun(req.user.id, examId, body.requestId, body.classId);
  }
  @Post(':id/start')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  startExam(@Param('id', ParseIntPipe) examId: number, @Request() req: any, @Body() body: StartSessionDto) {
    return this.examsService.startSession(req.user.id, examId, undefined, body.classId);
  }

  @Post(':id/practice/start')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  startPractice(@Param('id', ParseIntPipe) examId: number, @Request() req: any, @Body() body: StartSessionDto) {
    return this.examsService.startPracticeSession(req.user.id, examId, undefined, body.classId);
  }

  @Post('sessions/:sessionId/answer')
  @UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)
  @Roles('student')
  submitAnswer(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() dto: SubmitAnswerDto,
    @Request() req: any,
  ) {
    return this.examsService.submitAnswer(sessionId, req.user.id, dto.questionId, dto.content, {
      writingDurationSeconds: dto.writingDurationSeconds,
      timeSpentSeconds: dto.timeSpentSeconds,
      wordCount: dto.wordCount,
    });
  }

  @Post('sessions/:sessionId/telemetry')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  submitWritingTelemetry(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() dto: SubmitWritingTelemetryDto,
    @Request() req: any,
  ) {
    return this.examsService.recordWritingTelemetry(sessionId, req.user.id, dto);
  }

  @Post('sessions/:sessionId/submit')
  @UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)
  @Roles('student')
  submitExam(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() dto: SubmitExamDto | undefined,
    @Request() req: any,
  ) {
    return this.examsService.submitExam(sessionId, req.user.id, dto?.answers);
  }
}
