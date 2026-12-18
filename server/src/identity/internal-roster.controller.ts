import { BadRequestException, Body, Controller, HttpCode, Param, ParseUUIDPipe, Put, Query, UseGuards } from '@nestjs/common';

import { InternalKeyGuard } from './internal-key.guard';
import { InternalRosterService, type ClassPush, type IdentityPush } from './internal-roster.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const invalid = (field: string) => new BadRequestException({ code: 'INVALID_PUSH', field, message: `Invalid ${field}` });
const record = (value: unknown, field: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid(field);
  return value as Record<string, unknown>;
};
const text = (value: unknown, field: string, min: number, max: number): string => {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) throw invalid(field);
  return value.trim();
};
const flag = (value: unknown, field: string): boolean => {
  if (typeof value !== 'boolean') throw invalid(field);
  return value;
};
const uuids = (value: unknown, field: string, max: number): string[] => {
  if (!Array.isArray(value) || value.length > max || value.some((id) => typeof id !== 'string' || !UUID.test(id))) throw invalid(field);
  return value as string[];
};

/** Same rules as the speaking zod schemas (speaking/apps/api/src/identity/internal-roster.controller.ts). Writing has no zod. */
export function parseIdentityPush(input: unknown): IdentityPush {
  const body = record(input, 'body');
  if (!['ADMIN', 'TEACHER', 'STUDENT'].includes(body.role as string)) throw invalid('role');
  if (!Number.isInteger(body.authVersion) || (body.authVersion as number) < 0) throw invalid('authVersion');
  return {
    role: body.role as IdentityPush['role'],
    account: text(body.account, 'account', 1, 254),
    name: text(body.name, 'name', 1, 120),
    authVersion: body.authVersion as number,
    enabled: flag(body.enabled, 'enabled'),
    readOnly: flag(body.readOnly, 'readOnly'),
    disabled: flag(body.disabled, 'disabled'),
  };
}

export function parseClassPush(input: unknown): ClassPush {
  const body = record(input, 'body');
  if (!Array.isArray(body.teachers) || body.teachers.length > 50) throw invalid('teachers');
  const teachers = body.teachers.map((row, index) => {
    const teacher = record(row, `teachers[${index}]`);
    if (typeof teacher.identityId !== 'string' || !UUID.test(teacher.identityId)) throw invalid(`teachers[${index}].identityId`);
    return { identityId: teacher.identityId, lead: flag(teacher.lead, `teachers[${index}].lead`) };
  });
  return {
    name: text(body.name, 'name', 1, 120),
    schoolName: text(body.schoolName, 'schoolName', 0, 200),
    enabled: flag(body.enabled, 'enabled'),
    teachers,
    studentIds: uuids(body.studentIds, 'studentIds', 2000),
    ...(body.preserveSchoolFor === undefined ? {} : { preserveSchoolFor: uuids(body.preserveSchoolFor, 'preserveSchoolFor', 2000) }),
  };
}

/**
 * Receives full-state roster pushes from the account center. Not reachable with a user token.
 * Bodies are validated here (not by the global whitelist pipe), so `@Body()` takes the raw object.
 */
@UseGuards(InternalKeyGuard)
@Controller('api/internal/roster')
export class InternalRosterController {
  constructor(private readonly roster: InternalRosterService) {}

  @Put('identities/:identityId')
  @HttpCode(200)
  putIdentity(@Param('identityId', ParseUUIDPipe) identityId: string, @Body() body: unknown, @Query('link') link?: string) {
    if (link !== undefined && !/^\d+$/.test(link)) throw invalid('link');
    return this.roster.putIdentity(identityId, parseIdentityPush(body), link);
  }

  @Put('classes/:classId')
  @HttpCode(200)
  putClass(@Param('classId', ParseUUIDPipe) classId: string, @Body() body: unknown) {
    return this.roster.putClass(classId, parseClassPush(body));
  }
}
