import { Body, ConflictException, Controller, ForbiddenException, Get, Header, Param, ParseIntPipe, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsInt, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth/guards';
import { ensureExamManageAccess, ensureQuestionAccess } from '../auth/access';
import { runDefinition } from '../exams/run-definition';

class ExplanationDto {
  @IsString() @MaxLength(4000) sentence: string;
  @IsString() @MaxLength(4000) explanation: string;
}
class MaterialDto {
  @IsString() @MaxLength(20000) exampleZh: string;
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ExplanationDto) explanations: ExplanationDto[];
  @IsInt() @Min(0) version: number;
}
@Controller('api/question-materials')
@UseGuards(JwtAuthGuard, RolesGuard)
export class QuestionLearningMaterialController {
  constructor(private readonly prisma: PrismaService) {}
  @Get(':id') @Header('Cache-Control', 'private, no-store')
  async get(@Param('id', ParseIntPipe) id: number, @Query('sessionId') sessionId: string, @Request() req: any) {
    if (req.user.role === 'student') {
      if (!Number.isSafeInteger(Number(sessionId)) || Number(sessionId) < 1) throw new ForbiddenException('交卷後才能查看範例與解析');
      const session = await this.prisma.examSession.findFirst({ where: { id: Number(sessionId) || -1, studentId: req.user.id, status: { in: ['submitted', 'graded'] }, exam: { questions: { some: { id } } } }, select: { id: true } });
      if (!session) throw new ForbiddenException('交卷後才能查看範例與解析');
      const saved = await runDefinition(this.prisma, session.id);
      if (saved) return saved.questions.find(question => question.id === id)?.learningMaterial ?? { questionId: id, exampleZh: '', explanations: [], version: 0 };
    } else await ensureQuestionAccess(this.prisma, req.user, id);
    return await this.prisma.questionLearningMaterial.findUnique({ where: { questionId: id } }) ?? { questionId: id, exampleZh: '', explanations: [], version: 0 };
  }
  @Put(':id') @Roles('admin', 'teacher')
  async put(@Param('id', ParseIntPipe) id: number, @Body() body: MaterialDto, @Request() req: any) {
    const examId = await ensureQuestionAccess(this.prisma, req.user, id);
    await ensureExamManageAccess(this.prisma, req.user, examId);
    if (body.explanations.length > 100 || body.explanations.some(row => !row.sentence.trim() || !row.explanation.trim())) throw new ConflictException('每句解析需填寫原句與解析，最多 100 句');
    const data = { exampleZh: body.exampleZh.trim(), explanations: body.explanations.map(row => ({ sentence: row.sentence.trim(), explanation: row.explanation.trim() })), version: body.version + 1 };
    try {
      if (body.version === 0) return await this.prisma.questionLearningMaterial.create({ data: { questionId: id, ...data } });
      const updated = await this.prisma.questionLearningMaterial.updateMany({ where: { questionId: id, version: body.version }, data });
      if (!updated.count) throw new ConflictException('教材已被更新，請重新載入後再編輯');
      return this.prisma.questionLearningMaterial.findUniqueOrThrow({ where: { questionId: id } });
    } catch (error) { if ((error as { code?: string }).code === 'P2002') throw new ConflictException('教材已被更新，請重新載入後再編輯'); throw error; }
  }
}
