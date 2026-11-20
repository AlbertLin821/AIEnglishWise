import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '@speakingwise/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { AccountSecurityService } from './account-security.service.js';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(72).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password is too long');
const emailInput = z.object({ email }).strict();
const codeInput = z.object({ email, code: z.string().regex(/^\d{6}$/), newPassword: password }).strict();
const changeInput = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password }).strict();
const accountInput = z.object({ email, name: z.string().trim().min(1).max(80), role: z.enum(['TEACHER', 'STUDENT']), classId: z.string().uuid().optional(), password: password.optional(), provisionRequestId: z.string().uuid().optional() }).strict();

@Controller('account-security')
export class AccountSecurityController {
  constructor(private readonly service: AccountSecurityService) {}
  @Post('student-reset') requestStudent(@Body(new ZodValidationPipe(emailInput)) body: z.infer<typeof emailInput>) { return this.service.requestStudentReset(body.email); }
  @Post('email-code') requestCode(@Body(new ZodValidationPipe(emailInput)) body: z.infer<typeof emailInput>) { return this.service.requestEmailCode(body.email); }
  @Post('reset-password') reset(@Body(new ZodValidationPipe(codeInput)) body: z.infer<typeof codeInput>) { return this.service.resetWithCode(body.email, body.code, body.newPassword); }
  @Post('change-password') @UseGuards(JwtAuthGuard) change(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(changeInput)) body: z.infer<typeof changeInput>) { return this.service.changePassword(user.id, body.currentPassword, body.newPassword); }
  @Get('requests') @UseGuards(JwtAuthGuard) requests(@CurrentUser() user: AuthUser) { return this.service.requests(user); }
  @Post('requests/:id/resolve') @UseGuards(JwtAuthGuard) resolve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.resolve(user, id); }
  @Post('accounts') @UseGuards(JwtAuthGuard) create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(accountInput)) body: z.infer<typeof accountInput>) { return this.service.createAccount(user, body); }
}
