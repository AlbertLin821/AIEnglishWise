import { Controller, Post, Body } from '@nestjs/common';
import { AuthService } from './auth.service';
import { IsEmail, IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class TeacherLoginDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(128)
  password: string;
}

export class StudentLoginDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  studentId: string;
}

export class RequestResetDto {
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{6}$/, { message: '驗證碼需為 6 位數字' })
  code: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8, { message: '密碼至少須 8 個字元' })
  @MaxLength(128)
  newPassword: string;
}

@Controller('api/auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('login')
  async teacherLogin(@Body() dto: TeacherLoginDto) {
    return this.authService.login(dto.email, dto.password);
  }

  @Post('student/verify')
  async studentVerify(@Body() dto: StudentLoginDto) {
    const { student, accessToken } = await this.authService.verifyStudent(dto.studentId);
    const classIds = student.classes.map((row) => row.class.id);
    const classNames = student.classes.map((row) => row.class.name);
    return {
      accessToken,
      student: {
        id: student.id,
        studentId: student.studentId,
        name: student.name,
        schoolName: student.schoolName,
        classIds,
        classNames,
        className: classNames.join('、'),
      },
    };
  }

  @Post('request-reset')
  async requestReset(@Body() dto: RequestResetDto) {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.email, dto.code, dto.newPassword);
  }
}
