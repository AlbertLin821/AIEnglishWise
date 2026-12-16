import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { accountSchema, type AuthUser } from '@speakingwise/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { AccountSecurityService } from './account-security.service.js';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(72).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password is too long');
const studentInput = z.object({ email: accountSchema }).strict();
const emailInput = z.object({ email }).strict();
const codeInput = z.object({ email, code: z.string().regex(/^\d{6}$/), newPassword: password }).strict();
const changeInput = z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(6).max(72).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password is too long') }).strict();
const studentPassword = changeInput.shape.newPassword.refine(value => value === value.trim());
// A first password may be the account name at any length; the service enforces the rest.
const initialPassword = z.string().min(1).max(72).refine(value => value === value.trim() && Buffer.byteLength(value, 'utf8') <= 72);
const studentProfile = z.object({ name: z.string().trim().min(1).max(80), schoolName: z.string().trim().max(200) });
const studentImport = z.object({
  classId: z.string().uuid(), initialPassword: initialPassword.optional(),
  students: z.array(studentProfile.extend({ email: accountSchema, initialPassword: initialPassword.optional() }).strict()).min(1).max(50),
}).strict();
const studentEdit = studentProfile.extend({ classId: z.string().uuid(), studentId: z.string().uuid() }).strict();
const studentReset = z.object({
  classId: z.string().uuid(), password: studentPassword.optional(), passwords: z.array(studentPassword).min(1).max(50).optional(), studentIds: z.array(z.string().uuid()).min(1).max(50),
}).strict();
const accountInput = z.object({ email: accountSchema, name: z.string().trim().min(1).max(80), role: z.enum(['TEACHER', 'STUDENT']), classId: z.string().uuid().optional(), schoolName: studentProfile.shape.schoolName.optional(), password: initialPassword, provisionRequestId: z.string().uuid().optional() }).strict().refine(row => row.role !== 'TEACHER' || (email.safeParse(row.email).success && password.safeParse(row.password).success));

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
  @Post('student-reset') requestStudent(@Body(new ZodValidationPipe(studentInput)) body: z.infer<typeof studentInput>) { return this.service.requestStudentReset(body.email); }
  @Post('email-code') requestCode(@Body(new ZodValidationPipe(emailInput)) body: z.infer<typeof emailInput>) { return this.service.requestEmailCode(body.email); }
  @Post('reset-password') reset(@Body(new ZodValidationPipe(codeInput)) body: z.infer<typeof codeInput>) { return this.service.resetWithCode(body.email, body.code, body.newPassword); }
  @Post('change-password') @UseGuards(JwtAuthGuard) change(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(changeInput)) body: z.infer<typeof changeInput>) { return this.service.changePassword(user.id, body.currentPassword, body.newPassword); }
  @Get('requests') @UseGuards(JwtAuthGuard) requests(@CurrentUser() user: AuthUser) { return this.service.requests(user); }
  @Post('requests/:id/resolve') @UseGuards(JwtAuthGuard) resolve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(z.object({ newPassword: studentPassword }).strict())) body: { newPassword: string }) {
    return this.service.resolve(user, id, body.newPassword);
  }
  @Post('students/import') @UseGuards(JwtAuthGuard)
  importStudents(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(studentImport)) body: z.infer<typeof studentImport>) {
    return this.service.importStudents(user, body);
  }

  @Post('students/edit') @UseGuards(JwtAuthGuard)
  editStudent(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(studentEdit)) body: z.infer<typeof studentEdit>) {
    return this.service.editStudent(user, body);
  }

  @Post('students/reset-passwords') @UseGuards(JwtAuthGuard)
  resetStudents(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(studentReset)) body: z.infer<typeof studentReset>) {
    return this.service.resetStudents(user, body);
  }

  @Post('accounts') @UseGuards(JwtAuthGuard) create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(accountInput)) body: z.infer<typeof accountInput>) { return this.service.createAccount(user, body); }
}
