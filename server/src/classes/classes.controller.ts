import {
  Controller, Get, Post, Put, Delete, Param, Body, UseGuards, Request, ParseIntPipe, Query,
} from '@nestjs/common';
import { ClassesService } from './classes.service';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import { ArrayMaxSize, IsEmail, IsNotEmpty, IsString, IsOptional, IsInt, IsBoolean, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateClassDto {
  @IsNotEmpty() @IsString() name: string;
  @IsOptional() @IsString() description?: string;
}

class NewClassDto extends CreateClassDto {
  @IsOptional() @IsEmail() teacherEmail?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsEmail({}, {each:true}) assistantEmails?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsString({each:true}) students?: string[];
}

class ClassImportItem {
  @IsNotEmpty() @IsString() name: string;
  @IsOptional() @IsString() description?: string;
}

export class BulkImportClassesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ClassImportItem)
  classes: ClassImportItem[];
}

export class AddTeacherDto {
  @IsInt() teacherId: number;

  @IsOptional()
  @IsString()
  role?: string;
}

export class ClearStudentsDto {
  @IsOptional()
  @IsBoolean()
  deleteStudentRecords?: boolean;
}

@Controller('api/classes')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ClassesController {
  constructor(private classesService: ClassesService) {}

  @Get()
  @Roles('admin', 'teacher')
  findAll(
    @Request() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.classesService.findAll(
      req.user,
      page ? parseInt(page) : undefined,
      limit ? parseInt(limit) : undefined,
    );
  }

  @Get('options')
  @Roles('admin', 'teacher')
  findOptions(@Request() req: any, @Query('includeDeleted') includeDeleted?: string) {
    return this.classesService.findOptions(req.user, includeDeleted === 'true');
  }

  @Get(':id')
  @Roles('admin', 'teacher')
  findOne(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.classesService.findById(id, req.user);
  }

  @Get(':id/stats')
  @Roles('admin', 'teacher')
  getStats(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.classesService.getClassStats(id, req.user);
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: NewClassDto, @Request() req: any) {
    return this.classesService.create(dto, req.user.id);
  }

  @Post('import')
  @Roles('admin')
  bulkImport(@Body() dto: BulkImportClassesDto, @Request() req: any) {
    return this.classesService.bulkImport(dto.classes, req.user.id);
  }

  @Put(':id')
  @Roles('admin', 'teacher')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: CreateClassDto, @Request() req: any) {
    return this.classesService.update(id, dto, req.user);
  }

  @Delete(':id')
  @Roles('admin', 'teacher')
  delete(
    @Param('id', ParseIntPipe) id: number,
    @Request() req: any,
    @Query('deleteStudents') deleteStudents?: string,
  ) {
    return this.classesService.delete(id, req.user, deleteStudents === 'true');
  }

  @Post(':id/clear-students')
  @Roles('admin', 'teacher')
  clearStudents(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ClearStudentsDto,
    @Request() req: any,
  ) {
    return this.classesService.clearStudents(id, req.user, dto.deleteStudentRecords === true);
  }

  @Post(':id/teachers')
  @Roles('admin')
  addTeacher(@Param('id', ParseIntPipe) id: number, @Body() dto: AddTeacherDto, @Request() req: any) {
    const role = dto.role === 'owner' ? 'owner' : 'member';
    return this.classesService.assignTeacher(id, dto.teacherId, role, req.user);
  }

  @Delete(':id/teachers/:teacherId')
  @Roles('admin')
  removeTeacher(
    @Param('id', ParseIntPipe) id: number,
    @Param('teacherId', ParseIntPipe) teacherId: number,
    @Request() req: any,
  ) {
    return this.classesService.removeTeacher(id, teacherId, req.user);
  }
}
