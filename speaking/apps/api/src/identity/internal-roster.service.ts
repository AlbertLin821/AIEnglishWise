import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service.js';

/** Payloads pushed by the account center (speaking/apps/accounts/src/sync/platform-client.ts). */
export interface IdentityPush {
  role: 'ADMIN' | 'TEACHER' | 'STUDENT';
  account: string;
  name: string;
  authVersion: number;
  enabled: boolean;
  readOnly: boolean;
  disabled: boolean;
}

export interface ClassPush {
  name: string;
  schoolName: string;
  enabled: boolean;
  teachers: { identityId: string; lead: boolean }[];
  studentIds: string[];
  preserveSchoolFor?: string[];
}

export function localEmail(body: Pick<IdentityPush, 'role' | 'account'>): string {
  const account = body.account.trim().toLowerCase();
  return body.role === 'STUDENT' ? `${account}@students.aienglishwise.local` : account;
}

/** Password login now lives in the account center; local hashes are never valid bcrypt hashes. */
function unusablePasswordHash(): string {
  return `!identity:${randomBytes(24).toString('hex')}`;
}

const OPEN_SESSIONS: ('NOT_STARTED' | 'IN_PROGRESS')[] = ['NOT_STARTED', 'IN_PROGRESS'];
const LIVE_RUNS = ['RESERVED', 'RECORDING', 'SUSPENDED'];

const emailInUse = () => new ConflictException({ code: 'EMAIL_IN_USE', message: 'Another account already uses this email' });

/** Which unique column a P2002 hit; Prisma reports field names (or the index name) in meta.target. */
function uniqueViolation(error: unknown): string | undefined {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return undefined;
  return JSON.stringify(error.meta?.target ?? '');
}

@Injectable()
export class InternalRosterService {
  constructor(private readonly prisma: PrismaService) {}

  /** Full-state upsert of one identity. `link` names an existing local user to adopt (legacy migration). */
  async putIdentity(identityId: string, body: IdentityPush, link?: string): Promise<{ localId: string }> {
    const data = {
      email: localEmail(body),
      name: body.name,
      role: body.role,
      identityAuthVersion: body.authVersion,
      platformEnabled: !body.disabled && body.enabled,
      platformReadOnly: !body.disabled && !body.enabled && body.readOnly,
    };
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.user.findUnique({ where: { identityId }, select: { id: true, email: true } });
        if (body.role === 'STUDENT' && current?.email === body.account) data.email = body.account;
        const holder = await tx.user.findUnique({ where: { email: data.email }, select: { id: true, identityId: true } });
        if (current) {
          if (holder && holder.id !== current.id) throw emailInUse();
          await tx.user.update({ where: { id: current.id }, data });
          return { localId: current.id };
        }
        if (link) {
          if (holder && holder.id !== link) throw emailInUse();
          const target = await tx.user.findUnique({ where: { id: link }, select: { id: true, identityId: true } });
          if (!target || target.identityId) throw new ConflictException({ code: 'LINK_INVALID', message: 'The link target does not exist or is already linked' });
          await tx.user.update({ where: { id: target.id }, data: { ...data, identityId } });
          return { localId: target.id };
        }
        if (holder) throw emailInUse();
        const created = await tx.user.create({ data: { ...data, identityId, passwordHash: unusablePasswordHash() }, select: { id: true } });
        return { localId: created.id };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const target = uniqueViolation(error);
      // Two first pushes of one identity raced; the account center retries and the next push updates the row.
      if (target?.includes('identityId')) throw new ConflictException({ code: 'CONCURRENT_PUSH', message: 'Retry this push' });
      if (target !== undefined) throw emailInUse();
      throw error;
    }
  }

  /** Full-state upsert of one roster class: lead teacher, co-teachers, active and removed students. */
  async putClass(rosterClassId: string, body: ClassPush): Promise<{ localId: string | null }> {
    const teacherIdentities = [...new Set(body.teachers.map((row) => row.identityId))];
    const studentIdentities = [...new Set(body.studentIds)];
    const wanted = [...new Set([...teacherIdentities, ...studentIdentities])];
    const users = await this.prisma.user.findMany({ where: { identityId: { in: wanted } }, select: { id: true, identityId: true } });
    const local = new Map(users.map((row) => [row.identityId!, row.id]));
    const missing = wanted.filter((id) => !local.has(id));
    if (missing.length) throw new ConflictException({ code: 'UNKNOWN_IDENTITY', identityIds: missing, message: 'Push these identities first' });

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.speakingClass.findUnique({ where: { rosterClassId }, select: { id: true, teacherId: true } });
      // A class closed on this platform that never ran here: nothing to create or close.
      if (!existing && !body.enabled) return { localId: null };
      const lead = body.teachers.find((row) => row.lead);
      const teacherId = lead ? local.get(lead.identityId)! : existing?.teacherId ?? (teacherIdentities[0] ? local.get(teacherIdentities[0])! : undefined);
      if (!teacherId) throw new UnprocessableEntityException({ code: 'CLASS_WITHOUT_TEACHER', message: 'A class needs at least one teacher' });

      const fields = { name: body.name, teacherId, platformEnabled: body.enabled, deletedAt: null };
      const classroom = existing
        ? await tx.speakingClass.update({ where: { id: existing.id }, data: fields, select: { id: true } })
        : await tx.speakingClass.create({ data: { ...fields, rosterClassId }, select: { id: true } });
      const classId = classroom.id;

      const coTeachers = teacherIdentities.map((id) => local.get(id)!).filter((id) => id !== teacherId);
      await tx.classTeacher.deleteMany({ where: { classId, teacherId: { notIn: coTeachers } } });
      if (coTeachers.length) await tx.classTeacher.createMany({ data: coTeachers.map((id) => ({ classId, teacherId: id })), skipDuplicates: true });

      const students = studentIdentities.map((id) => local.get(id)!);
      const dropped = (await tx.classMember.findMany({ where: { classId, removedAt: null, userId: { notIn: students } }, select: { userId: true } })).map((row) => row.userId);
      if (dropped.length) {
        // Same effect as the removed teaching removeStudent route (non-permanent); credits were never touched there.
        await tx.classMember.updateMany({ where: { classId, userId: { in: dropped }, removedAt: null }, data: { removedAt: new Date() } });
        await tx.examSession.updateMany({ where: { userId: { in: dropped }, classId, status: { in: OPEN_SESSIONS } }, data: { status: 'EXPIRED' } });
        await tx.recordingRun.updateMany({ where: { userId: { in: dropped }, attempt: { classId }, status: { in: LIVE_RUNS } }, data: { status: 'CLOSED', reason: 'CLASS_ACCESS_REMOVED', role: 'WAITING', roleStartedAt: null } });
      }
      if (!body.enabled) {
        // Same effect as the removed removeClass route, minus deleting the class or its members: history stays readable.
        await tx.examSession.updateMany({ where: { classId, status: { in: OPEN_SESSIONS } }, data: { status: 'EXPIRED' } });
        await tx.recordingRun.updateMany({ where: { attempt: { classId }, status: { in: LIVE_RUNS } }, data: { status: 'CLOSED', reason: 'CLASS_PLATFORM_CLOSED', role: 'WAITING', roleStartedAt: null } });
        await tx.examPublication.updateMany({ where: { classId, active: true }, data: { active: false } });
      }
      if (students.length) {
        await tx.classMember.createMany({ data: students.map((userId) => ({ classId, userId })), skipDuplicates: true });
        await tx.classMember.updateMany({ where: { classId, userId: { in: students }, removedAt: { not: null } }, data: { removedAt: null } });
        const preserve = new Set(body.preserveSchoolFor);
        const sameSchool = studentIdentities.filter(id => !preserve.has(id)).map(id => local.get(id)!);
        await tx.user.updateMany({ where: { id: { in: sameSchool }, role: 'STUDENT', schoolName: { not: body.schoolName } }, data: { schoolName: body.schoolName } });
      }
      return { localId: classId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
