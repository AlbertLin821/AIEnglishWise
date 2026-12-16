import { Headers, Controller, Post, Get, Body, UseGuards, Request, Param, ParseIntPipe, Res } from '@nestjs/common';
import type { Response } from 'express';
import { IMAGE_COOKIE, IMAGE_COOKIE_PATH } from '../questions/image-credentials.interceptor';
import { AuthService } from './auth.service';
import { JwtAuthGuard, RolesGuard, Roles } from './guards';
import { IsEmail, IsIn, IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';

class FeedbackPreferenceDto {
  @IsIn(['en-zh', 'en-vi', 'zh-TW', 'en', 'vi'])
  feedbackLanguage: string;
}

export class TeacherLoginDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(128)
  password: string;
}

export class AccountLoginDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(254)
  account: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;
}

export class StudentLoginDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  studentId: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(128)
  password: string;
}

export class StudentResetRequestDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  studentId: string;
}

export class ResolveStudentResetDto {
  @IsString() @MinLength(6) @MaxLength(72)
  newPassword: string;
}

export class ChangeStudentPasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  currentPassword: string;

  @IsString()
  @MinLength(6, { message: '學生密碼至少須 6 個字元' })
  @MaxLength(72)
  newPassword: string;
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

  @Post('admin-switch')
  switchAdmin(@Headers('authorization') authorization?: string) {
    return this.authService.switchAdmin(authorization);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie(IMAGE_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: IMAGE_COOKIE_PATH });
    return { loggedOut: true };
  }

  @Post('login')
  async teacherLogin(@Body() dto: TeacherLoginDto) {
    return this.authService.login(dto.email, dto.password);
  }

  @Post('sign-in')
  async accountLogin(@Body() dto: AccountLoginDto) {
    return this.authService.loginAccount(dto.account, dto.password);
  }

  @Post('student/verify')
  async studentVerify(@Body() dto: StudentLoginDto) {
    const { student, accessToken } = await this.authService.verifyStudent(dto.studentId, dto.password);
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

  @Post('student/request-reset')
  requestStudentReset(@Body() dto: StudentResetRequestDto) {
    return this.authService.requestStudentPasswordReset(dto.studentId);
  }

  @Get('student/feedback-preference')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  feedbackPreference(@Request() req: any) {
    return this.authService.studentFeedbackPreference(req.user.id);
  }

  @Post('student/feedback-preference')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  setFeedbackPreference(@Body() dto: FeedbackPreferenceDto, @Request() req: any) {
    return this.authService.studentFeedbackPreference(req.user.id, dto.feedbackLanguage);
  }

  @Post('student/change-password')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  changeStudentPassword(@Body() dto: ChangeStudentPasswordDto, @Request() req: any) {
    return this.authService.changeStudentPassword(req.user.id, dto.currentPassword, dto.newPassword);
  }

  @Get('student/reset-requests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  listStudentResets(@Request() req: any) {
    return this.authService.listStudentPasswordResets(req.user);
  }

  @Post('student/reset-requests/:id/resolve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  resolveStudentReset(@Param('id', ParseIntPipe) id: number, @Request() req: any, @Body() dto: ResolveStudentResetDto) {
    return this.authService.resolveStudentPasswordReset(id, req.user, dto.newPassword);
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
