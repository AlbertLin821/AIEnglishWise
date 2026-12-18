import {
  Controller, Get, Post, Put, Delete, Param, Body,
  UseGuards, ParseIntPipe, Request, Header,
} from '@nestjs/common';
import { QuestionsService } from './questions.service';
import type { DraftInput } from './practice-question-draft';
import type { TeacherActor } from '../auth/access';
import type { Response } from 'express';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import {
  IsNotEmpty,
  IsString,
  IsInt,
  IsArray,
  IsOptional,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

class CreateQuestionBody {
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsString() contentHtml?: string;
  @IsOptional() contentJson?: unknown;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) imageAlt?: string;
  @IsOptional() options?: unknown;
  @IsOptional() @IsString() answer?: string;
  @IsOptional() @IsString() word1?: string;
  @IsOptional() @IsString() word2?: string;
  @IsInt() orderNum: number;
  @IsOptional() @IsInt() @Min(1) @Max(1000) maxPoints?: number;
  @IsOptional() @IsInt() @Min(1) timeLimit?: number;
}

class UpdateQuestionBody {
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsString() contentHtml?: string;
  @IsOptional() contentJson?: unknown;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) imageAlt?: string;
  @IsOptional() options?: unknown;
  @IsOptional() @IsString() answer?: string;
  @IsOptional() @IsString() word1?: string;
  @IsOptional() @IsString() word2?: string;
  @IsOptional() @IsInt() orderNum?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1000) maxPoints?: number;
  @IsOptional() @IsInt() @Min(1) timeLimit?: number;
}

class BulkQuestionItem {
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsString() contentHtml?: string;
  @IsOptional() contentJson?: unknown;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) imageAlt?: string;
  @IsOptional() options?: unknown;
  @IsOptional() @IsString() answer?: string;
  @IsOptional() @IsString() word1?: string;
  @IsOptional() @IsString() word2?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1000) maxPoints?: number;
  @IsOptional() @IsInt() @Min(1) timeLimit?: number;
}

export class BulkCreateDto {
  @IsArray()
  @Type(() => BulkQuestionItem)
  questions: BulkQuestionItem[];
}

export class ReorderDto {
  @IsArray()
  questions: { id: number; orderNum: number }[];
}

class UploadQuestionImageDto {
  @IsOptional() @IsInt() @Min(1) examId?: number;
  @IsString() fileName: string;
  @IsString() mimeType: string;
  @IsString() data: string;
}

@Controller('api/questions')
@UseGuards(JwtAuthGuard, RolesGuard)
export class QuestionsController {
  constructor(private questionsService: QuestionsService) {}

  @Get('exam/:examId')
  @Roles('admin', 'teacher')
  findByExam(@Param('examId', ParseIntPipe) examId: number, @Request() req: any) {
    return this.questionsService.findByExam(examId, req.user);
  }

  @Post('exam/:examId')
  @Roles('admin', 'teacher')
  create(@Param('examId', ParseIntPipe) examId: number, @Body() dto: CreateQuestionBody, @Request() req: any) {
    return this.questionsService.create({ ...dto, examId }, req.user);
  }

  @Post('exam/:examId/generate')
  @Roles('admin', 'teacher')
  @Header('Cache-Control', 'private, no-store')
  async generate(
    @Param('examId', ParseIntPipe) examId: number,
    @Body() dto: DraftInput,
    @Request() req: { user: TeacherActor; res?: Response },
  ) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    req.res?.once('close', cancel);
    try {
      return await this.questionsService.generatePracticeDraft(examId, dto, req.user, controller.signal);
    } finally {
      req.res?.off('close', cancel);
    }
  }

  @Post('exam/:examId/bulk')
  @Roles('admin', 'teacher')
  bulkCreate(
    @Param('examId', ParseIntPipe) examId: number,
    @Body() dto: BulkCreateDto,
    @Request() req: any,
  ) {
    return this.questionsService.bulkCreate(examId, dto.questions, req.user);
  }

  @Post('image')
  @Roles('admin', 'teacher')
  uploadImage(@Body() dto: UploadQuestionImageDto, @Request() req: any) {
    return this.questionsService.saveQuestionImage(dto, req.user);
  }

  @Put('reorder')
  @Roles('admin', 'teacher')
  reorder(@Body() dto: ReorderDto, @Request() req: any) {
    return this.questionsService.reorder(dto.questions, req.user);
  }

  @Put(':id')
  @Roles('admin', 'teacher')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateQuestionBody, @Request() req: any) {
    return this.questionsService.update(id, dto, req.user);
  }

  @Delete(':id')
  @Roles('admin', 'teacher')
  delete(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.questionsService.delete(id, req.user);
  }
}
