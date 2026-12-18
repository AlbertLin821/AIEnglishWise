import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '@speakingwise/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { AccountSecurityService } from './account-security.service.js';

// Student import, edit, password resets, account creation, requests, change-password, email-code,
// reset-password and student-reset were removed: roster and passwords now live in the account center.
@Controller('account-security')
export class AccountSecurityController {
  constructor(private readonly service: AccountSecurityService) {}
  @Get('credits/classes/:id') @UseGuards(JwtAuthGuard) classBalance(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.classBalance(actor, id);
  }
  @Post('credits/classes/:id/grants') @UseGuards(JwtAuthGuard) grantClass(
    @CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(z.object({ amount: z.number().int().positive().max(2147483647), requestId: z.string().uuid() }).strict()))
    body: { amount: number; requestId: string },
  ) { return this.service.grantClassCredits(user, id, body.amount, body.requestId); }
  @Get('credits/me') @UseGuards(JwtAuthGuard) myCredits(@CurrentUser() user: AuthUser) {
    return this.service.myCredits(user);
  }
  @Get('credits/teachers') @UseGuards(JwtAuthGuard) teacherCredits(@CurrentUser() user: AuthUser) {
    return this.service.teacherCredits(user);
  }
  @Post('credits/teachers/:id/grants') @UseGuards(JwtAuthGuard) grant(
    @CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(z.object({ amount: z.number().int().positive().max(2147483647), requestId: z.string().uuid() }).strict()))
    body: { amount: number; requestId: string },
  ) { return this.service.grantCredits(user, id, body.amount, body.requestId); }
}
