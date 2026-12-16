import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  ParseIntPipe,
  Request,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { StudentsService } from './students.service';
import { PortfolioQuery } from './portfolio-query';
function optionalSessionId(value?: string): number | undefined {
  if (value === undefined) return undefined;
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new BadRequestException('作答場次格式錯誤');
  return id;
}
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import { IsNotEmpty, IsString, IsInt, IsArray, ArrayUnique, ArrayMinSize, ArrayMaxSize, ValidateNested, IsOptional, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

class StudentImportItem {
  @IsOptional() @IsString() @MaxLength(72) initialPassword?: string;
  @IsNotEmpty() @IsString() @MaxLength(64) studentId: string;
  @IsNotEmpty() @IsString() @MaxLength(128) name: string;
  @IsNotEmpty() @IsString() @MaxLength(200) schoolName: string;
}

class InitialPasswordDto {
  @IsOptional() @IsString() @MaxLength(72)
  initialPassword?: string;
}

export class BulkImportDto extends InitialPasswordDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StudentImportItem)
  students: StudentImportItem[];

  @IsInt()
  classId: number;

  @IsOptional() @IsString()
  importSessionId?: string;
}

export class CancelImportDto {
  @IsNotEmpty() @IsString()
  importSessionId: string;
}

export class CreateStudentDto extends InitialPasswordDto {
  @IsNotEmpty() @IsString() @MaxLength(64) studentId: string;
  @IsNotEmpty() @IsString() @MaxLength(128) name: string;
  @IsNotEmpty() @IsString() @MaxLength(200) schoolName: string;
  @IsInt() @Min(1) classId: number;
}

export class ResetStudentsDto {
  @IsInt() @Min(1) classId: number;
  @IsArray() @ArrayUnique() @ArrayMinSize(1) @ArrayMaxSize(50) @IsInt({ each: true }) @Min(1, { each: true })
  studentIds: number[];
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(72) password?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(72, { each: true })
  passwords?: string[];
}

export class UpdateStudentDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(128) name?: string;
  @IsOptional() @IsString() @MaxLength(200) schoolName?: string;
}

@Controller('api/students')
export class StudentsController {
  constructor(private studentsService: StudentsService) {}

  private assertStudentSelf(req: { user?: { id: number; role: string } }, id: number) {
    if (req.user?.role !== 'student' || Number(req.user.id) !== Number(id)) {
      throw new ForbiddenException('無權存取此學生資料');
    }
  }

  @Get(':id/portfolio')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher', 'student')
  portfolio(@Param('id', ParseIntPipe) id: number, @Query() query: PortfolioQuery, @Request() req: any) {
    if (req.user.role === 'student') this.assertStudentSelf(req, id);
    return this.studentsService.portfolio(id, req.user, query);
  }

  @Get('directory')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  directory(@Request() req: {user:{id:number;role:string}}, @Query('q') q = '', @Query('page') page = '1') {
    const value = Number(page);
    if (typeof q !== 'string' || q.length > 254 || !Number.isSafeInteger(value) || value < 1 || value > 100000) {
      throw new BadRequestException('查詢條件無效');
    }
    return this.studentsService.directory(req.user, q.trim(), value);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  list(
    @Request() req: { user: { id: number; role: string } },
    @Query('classId') classIdStr: string | undefined,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const p = page ? parseInt(page, 10) : undefined;
    const l = limit ? parseInt(limit, 10) : undefined;
    if (classIdStr === undefined || classIdStr === '') {
      if (req.user.role !== 'admin') {
        throw new ForbiddenException('僅管理員可查詢全校學生');
      }
      return this.studentsService.findAllPaginated(p, l);
    }
    const classId = parseInt(classIdStr, 10);
    if (Number.isNaN(classId)) {
      throw new BadRequestException('classId 無效');
    }
    return this.studentsService.findByClass(classId, req.user, p, l);
  }

  /** 須置於 :id 之前，否則 :id 會先匹配 */
  @Get(':id/exams')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  getStudentExams(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    this.assertStudentSelf(req, id);
    return this.studentsService.getStudentExams(id);
  }

  @Get(':id/exams/:examId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  getStudentExamPreview(
    @Param('id', ParseIntPipe) id: number,
    @Param('examId', ParseIntPipe) examId: number,
    @Request() req: any,
  ) {
    this.assertStudentSelf(req, id);
    return this.studentsService.getStudentExamPreview(id, examId);
  }

  @Get(':id/exams/:examId/result')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  getStudentExamResult(
    @Param('id', ParseIntPipe) id: number,
    @Param('examId', ParseIntPipe) examId: number,
    @Request() req: any,
    @Query('sessionId') sessionId?: string,
  ) {
    this.assertStudentSelf(req, id);
    return this.studentsService.getStudentExamResult(id, examId, optionalSessionId(sessionId));
  }

  @Get(':id/exams/:examId/history')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  getStudentExamHistory(
    @Param('id', ParseIntPipe) id: number,
    @Param('examId', ParseIntPipe) examId: number,
    @Request() req: any,
    @Query('sessionId') sessionId?: string,
  ) {
    return this.studentsService.getStudentExamHistory(id, examId, req.user, optionalSessionId(sessionId));
  }

  @Post(':id/exams/:examId/review-request')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  requestExamReview(
    @Param('id', ParseIntPipe) id: number,
    @Param('examId', ParseIntPipe) examId: number,
    @Request() req: any,
    @Query('sessionId') sessionId?: string,
  ) {
    this.assertStudentSelf(req, id);
    return this.studentsService.requestExamReview(id, examId, optionalSessionId(sessionId));
  }

  @Post(':id/exams/:examId/review-resolve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  resolveExamReview(
    @Param('id', ParseIntPipe) id: number,
    @Param('examId', ParseIntPipe) examId: number,
    @Request() req: any,
    @Query('sessionId') sessionId?: string,
  ) {
    return this.studentsService.resolveExamReview(id, examId, req.user, optionalSessionId(sessionId));
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  findOne(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.studentsService.findById(id, req.user);
  }

  @Post('import')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  bulkImport(@Body() dto: BulkImportDto, @Request() req: any) {
    return this.studentsService.bulkImport(dto.students, dto.classId, req.user, dto.importSessionId, dto.initialPassword);
  }

  @Post('reset-passwords')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  resetPasswords(@Body() dto: ResetStudentsDto, @Request() req: any) {
    return this.studentsService.resetPasswords(dto, req.user);
  }

  @Post('import/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  cancelBulkImport(@Body() dto: CancelImportDto) {
    return this.studentsService.cancelBulkImport(dto.importSessionId);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  create(@Body() dto: CreateStudentDto, @Request() req: any) {
    return this.studentsService.create(dto, req.user);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateStudentDto, @Request() req: any) {
    return this.studentsService.update(id, dto, req.user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  delete(
    @Param('id', ParseIntPipe) id: number,
    @Request() req: any,
    @Query('classId') classId?: string,
  ) {
    if (classId !== undefined && (!/^\d+$/.test(classId) || Number(classId) < 1 || !Number.isSafeInteger(Number(classId)))) {
      throw new BadRequestException('classId 無效');
    }
    return this.studentsService.delete(
      id,
      req.user,
      classId && classId !== '' ? parseInt(classId, 10) : undefined,
    );
  }
}
