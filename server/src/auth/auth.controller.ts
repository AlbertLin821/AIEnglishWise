import { Controller, Post, Get, Body, UseGuards, Request, Res } from '@nestjs/common';
import type { Response } from 'express';
import { IMAGE_COOKIE, IMAGE_COOKIE_PATH } from '../questions/image-credentials.interceptor';
import { AuthService } from './auth.service';
import { JwtAuthGuard, RolesGuard, Roles } from './guards';
import { IsIn } from 'class-validator';

class FeedbackPreferenceDto {
  @IsIn(['en-zh', 'en-vi', 'zh-TW', 'en', 'vi'])
  feedbackLanguage: string;
}

/**
 * Sign-in, sign-up, password change and reset live in the account center. Writing receives its
 * RS256 access token and only exposes the session profile and learner preferences.
 */
@Controller('api/auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Get('session')
  @UseGuards(JwtAuthGuard)
  session(@Request() req: any) {
    return this.authService.session(req.user);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie(IMAGE_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: IMAGE_COOKIE_PATH });
    return { loggedOut: true };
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

  @Get('student/reset-requests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  listStudentResets(@Request() req: any) {
    return this.authService.listStudentPasswordResets(req.user);
  }
}
