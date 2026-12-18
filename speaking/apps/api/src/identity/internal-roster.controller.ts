import { Body, Controller, HttpCode, Inject, Param, ParseUUIDPipe, Put, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { InternalKeyGuard } from './internal-key.guard.js';
import { InternalRosterService, type ClassPush, type IdentityPush } from './internal-roster.service.js';

const identityPush = z.object({
  role: z.enum(['ADMIN', 'TEACHER', 'STUDENT']),
  account: z.string().trim().min(1).max(254),
  name: z.string().trim().min(1).max(120),
  authVersion: z.number().int().min(0),
  enabled: z.boolean(),
  readOnly: z.boolean(),
  disabled: z.boolean(),
});

const classPush = z.object({
  name: z.string().trim().min(1).max(120),
  schoolName: z.string().trim().max(200),
  enabled: z.boolean(),
  teachers: z.array(z.object({ identityId: z.string().uuid(), lead: z.boolean() })).max(50),
  studentIds: z.array(z.string().uuid()).max(2000),
  preserveSchoolFor: z.array(z.string().uuid()).max(2000).optional(),
});

const linkQuery = z.object({ link: z.string().uuid().optional() });

/** Receives full-state roster pushes from the account center. Not reachable with a user token. */
@UseGuards(InternalKeyGuard)
@Controller('internal/roster')
export class InternalRosterController {
  constructor(@Inject(InternalRosterService) private readonly roster: InternalRosterService) {}

  @Put('identities/:identityId')
  @HttpCode(200)
  putIdentity(
    @Param('identityId', ParseUUIDPipe) identityId: string,
    @Body(new ZodValidationPipe(identityPush)) body: IdentityPush,
    @Query(new ZodValidationPipe(linkQuery)) query: { link?: string },
  ) {
    return this.roster.putIdentity(identityId, body, query.link);
  }

  @Put('classes/:classId')
  @HttpCode(200)
  putClass(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Body(new ZodValidationPipe(classPush)) body: ClassPush,
  ) {
    return this.roster.putClass(classId, body);
  }
}
