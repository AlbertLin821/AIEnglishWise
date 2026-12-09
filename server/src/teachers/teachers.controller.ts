import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Delete,
  Param,
  UseGuards,
  Request,
  BadRequestException,
} from '@nestjs/common';
import { TeachersService } from './teachers.service';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';
import {
  IsInt, Min, Max,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  IsOptional,
  MinLength,
  IsArray,
  ValidateNested,
  IsUUID,
} from 'class-validator';
import { Type } from 'class-transformer';

class GrantCreditsDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(1) @Max(2147483647) amount: number;
}

export class UpdatePasswordDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: '密碼至少須 8 個字元' })
  password: string;
}

export class UpdateOwnPasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: '密碼至少須 8 個字元' })
  newPassword: string;
}

export class UpdateTeacherRoleDto {
  @IsString()
  @IsIn(['teacher', 'admin'])
  role: string;
}

export class CreateTeacherDto {
  @IsOptional() @IsUUID() provisionRequestId?: string;
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8, { message: '密碼至少須 8 個字元' })
  password: string;

  @IsNotEmpty()
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  role?: string;
}

export class BulkImportTeacherRowDto {
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8, { message: '密碼至少須 8 個字元' })
  password: string;

  @IsNotEmpty()
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  @IsIn(['teacher', 'admin'])
  role?: string;
}

export class BulkImportTeachersDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkImportTeacherRowDto)
  teachers: BulkImportTeacherRowDto[];
}

@Controller('api/teachers')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TeachersController {
  constructor(private teachersService: TeachersService) {}

  @Get('me')
  @Roles('teacher', 'admin')
  getProfile(@Request() req: any) {
    return this.teachersService.findById(req.user.id);
  }

  @Get()
  @Roles('admin')
  findAll() {
    return this.teachersService.findAll();
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreateTeacherDto) {
    return this.teachersService.create(dto);
  }

  @Get('classes/:id/credits')
  @Roles('admin')
  classBalance(@Param('id') id: string) { return this.teachersService.classBalance(Number(id)); }

  @Post('classes/:id/credits')
  @Roles('admin')
  grantClassCredits(@Request() req: { user: { id: number } }, @Param('id') id: string, @Body() dto: GrantCreditsDto) {
    return this.teachersService.grantClassCredits(req.user.id, Number(id), dto.amount, dto.requestId);
  }

  @Post(':id/credits')
  @Roles('admin')
  grantCredits(@Request() req: { user: { id: number } }, @Param('id') id: string, @Body() dto: GrantCreditsDto) {
    return this.teachersService.grantCredits(req.user.id, Number(id), dto.amount, dto.requestId);
  }

  @Post('import')
  @Roles('admin')
  bulkImport(@Body() dto: BulkImportTeachersDto) {
    return this.teachersService.bulkImport(dto.teachers);
  }

  @Patch('me/password')
  @Roles('teacher', 'admin')
  updateOwnPassword(@Request() req: { user: { id: number } }, @Body() dto: UpdateOwnPasswordDto) {
    return this.teachersService.updateOwnPassword(
      req.user.id,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  @Patch(':id/password')
  @Roles('admin')
  updatePassword(@Param('id') id: string, @Body() dto: UpdatePasswordDto) {
    const tid = Number.parseInt(id, 10);
    if (!Number.isFinite(tid) || tid < 1) {
      throw new BadRequestException('無效的教師編號');
    }
    return this.teachersService.updatePassword(tid, dto.password);
  }

  @Patch(':id/role')
  @Roles('admin')
  updateRole(
    @Request() req: { user: { id: number } },
    @Param('id') id: string,
    @Body() dto: UpdateTeacherRoleDto,
  ) {
    const tid = Number.parseInt(id, 10);
    if (!Number.isFinite(tid) || tid < 1) {
      throw new BadRequestException('無效的教師編號');
    }
    return this.teachersService.updateRole(req.user.id, tid, dto.role);
  }

  @Post('invite')
  @Roles('admin')
  invite(@Body('email') email: string) {
    return this.teachersService.inviteTeacher(email);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Request() req: { user: { id: number } }, @Param('id') id: string) {
    return this.teachersService.deleteTeacher(req.user.id, +id);
  }

}
