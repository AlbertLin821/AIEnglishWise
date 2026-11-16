import {
  Controller, Get, Post, Put, Delete, Param, Body, Query,
  UseGuards, Request, ParseIntPipe,
} from '@nestjs/common';
import { ExamsService } from './exams.service';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import { IsNotEmpty, IsString, IsOptional, IsInt, IsDateString, IsArray, ArrayMinSize, Min, ValidateNested, IsObject } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateExamDto {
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
  @IsInt() timeLimit: number;
  @IsDateString() startTime: string;
  @IsDateString() endTime: string;
}

export class UpdateExamDto {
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
  @IsOptional() @IsString() status?: string;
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
  @Roles('admin', 'viewer', 'teacher')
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
  @Roles('admin', 'viewer', 'teacher')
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
  @Roles('admin', 'viewer', 'teacher')
  getResultsByQuery(
    @Request() req: any,
    @Query('classId') classId?: string,
    @Query('examId') examId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('date') date?: string,
  ) {
    return this.examsService.getResults(
      req.user,
      classId ? parseInt(classId, 10) : undefined,
      examId ? parseInt(examId, 10) : undefined,
      page ? parseInt(page, 10) : undefined,
      limit ? parseInt(limit, 10) : undefined,
      date,
    );
  }

  @Get('results/:classId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'viewer', 'teacher')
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
  @Roles('admin', 'viewer', 'teacher')
  findOne(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.findById(id, req.user);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  create(@Body() dto: CreateExamDto, @Request() req: any) {
    return this.examsService.create({ ...dto, createdBy: req.user.id }, req.user);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateExamDto, @Request() req: any) {
    return this.examsService.update(id, dto, req.user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  delete(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.delete(id, req.user);
  }

  @Post(':id/publish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  publish(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.publish(id, req.user);
  }

  @Post(':id/unpublish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  unpublish(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.unpublish(id, req.user);
  }

  @Post(':id/copy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  copy(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.examsService.copy(id, req.user);
  }

  // === Student endpoints（學生 JWT + 後端 ownership 檢查）===
  @Post(':id/start')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  startExam(@Param('id', ParseIntPipe) examId: number, @Request() req: any) {
    return this.examsService.startSession(req.user.id, examId);
  }

  @Post(':id/practice/start')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  startPractice(@Param('id', ParseIntPipe) examId: number, @Request() req: any) {
    return this.examsService.startPracticeSession(req.user.id, examId);
  }

  @Post('sessions/:sessionId/answer')
  @UseGuards(JwtAuthGuard, RolesGuard)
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  submitExam(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() dto: SubmitExamDto | undefined,
    @Request() req: any,
  ) {
    return this.examsService.submitExam(sessionId, req.user.id, dto?.answers);
  }
}
