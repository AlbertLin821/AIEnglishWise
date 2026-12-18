import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { withStudentTransaction } from '../students/student-retirement';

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

/** Password login now lives in the account center; local hashes are never valid bcrypt hashes. */
function unusablePasswordHash(): string {
  return `!identity:${randomBytes(24).toString('hex')}`;
}

const OPEN_SESSIONS = ['pending', 'in_progress', 'paused'];

const emailInUse = () => new ConflictException({ code: 'EMAIL_IN_USE', message: 'Another account already uses this login' });
const linkInvalid = () => new ConflictException({ code: 'LINK_INVALID', message: 'The link target does not exist or is already linked' });

/** Which unique column a P2002 hit. Driver adapters report it under meta in different shapes, so search the whole meta. */
function uniqueViolation(error: unknown): string | undefined {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return undefined;
  return JSON.stringify(error.meta ?? {});
}

function parseLink(link: string | undefined): number | undefined {
  if (link === undefined) return undefined;
  const id = Number(link);
  if (!Number.isSafeInteger(id) || id < 1) throw linkInvalid();
  return id;
}

@Injectable()
export class InternalRosterService {
  constructor(private readonly prisma: PrismaService) {}

  /** Full-state upsert of one identity. `link` names an existing local row to adopt (legacy migration). */
  async putIdentity(identityId: string, body: IdentityPush, link?: string): Promise<{ localId: string }> {
    const linkId = parseLink(link);
    try {
      const localId = await withStudentTransaction(this.prisma, (tx) =>
        body.role === 'STUDENT' ? this.putStudent(tx, identityId, body, linkId) : this.putStaff(tx, identityId, body, linkId));
      return { localId: String(localId) };
    } catch (error) {
      const target = uniqueViolation(error);
      // Two first pushes of one identity raced; the account center retries and the next push updates the row.
      if (target?.includes('identity_id') || target?.includes('identityId')) throw new ConflictException({ code: 'CONCURRENT_PUSH', message: 'Retry this push' });
      if (target !== undefined) throw emailInUse();
      throw error;
    }
  }

  private bridge(body: IdentityPush) {
    return {
      name: body.name,
      identityAuthVersion: body.authVersion,
      platformEnabled: !body.disabled && body.enabled,
      platformReadOnly: !body.disabled && !body.enabled && body.readOnly,
    };
  }

  /** Students log in as `學校代碼-學號`; Writing keeps that in studentId and the unique accountKey. */
  private async putStudent(tx: Prisma.TransactionClient, identityId: string, body: IdentityPush, link?: number): Promise<number> {
    const account = body.account.trim();
    const data = { ...this.bridge(body), studentId: account, accountKey: account };
    if (await tx.teacher.findUnique({ where: { identityId }, select: { id: true } })) throw new ConflictException({ code: 'ROLE_MISMATCH', message: 'This identity is a staff account on Writing' });
    const current = await tx.student.findUnique({ where: { identityId }, select: { id: true, accountKey: true, studentId: true } });
    const holder = await tx.student.findUnique({ where: { accountKey: account }, select: { id: true } });
    if (current) {
      if (holder && holder.id !== current.id) throw emailInUse();
      await tx.student.update({ where: { id: current.id }, data: { ...data, studentId: current.accountKey === account ? current.studentId : account } });
      await this.closeRunsIfDisabled(tx, current.id, body);
      return current.id;
    }
    if (link) {
      if (holder && holder.id !== link) throw emailInUse();
      const target = await tx.student.findUnique({ where: { id: link }, select: { id: true, identityId: true, deletedAt: true } });
      if (!target || target.identityId || target.deletedAt) throw linkInvalid();
      await tx.student.update({ where: { id: target.id }, data: { ...data, identityId } });
      await this.closeRunsIfDisabled(tx, target.id, body);
      return target.id;
    }
    if (holder) throw emailInUse();
    return (await tx.student.create({ data: { ...data, identityId }, select: { id: true } })).id;
  }

  /**
   * Disabling an account ends its open runs, as the removed student delete did (retireStudentAccounts),
   * but keeps the row, answers and scores. Credits are untouched. Repeated pushes find nothing open.
   */
  private async closeRunsIfDisabled(tx: Prisma.TransactionClient, studentId: number, body: IdentityPush): Promise<void> {
    if (!body.disabled) return;
    await tx.examSession.updateMany({ where: { studentId, status: { in: OPEN_SESSIONS } }, data: { status: 'cancelled', resultFlag: 'identity_disabled' } });
  }

  /** Staff log in with email. ADMIN maps to role admin; TEACHER to teacher, keeping a viewer an admin set locally. */
  private async putStaff(tx: Prisma.TransactionClient, identityId: string, body: IdentityPush, link?: number): Promise<number> {
    const email = body.account.trim().toLowerCase();
    if (await tx.student.findUnique({ where: { identityId }, select: { id: true } })) throw new ConflictException({ code: 'ROLE_MISMATCH', message: 'This identity is a student account on Writing' });
    const roleFor = (existing?: string) => (body.role === 'ADMIN' ? 'admin' : existing === 'viewer' ? 'viewer' : 'teacher');
    const current = await tx.teacher.findUnique({ where: { identityId }, select: { id: true, role: true } });
    const holder = await tx.teacher.findUnique({ where: { email }, select: { id: true } });
    const data = { ...this.bridge(body), email };
    if (current) {
      if (holder && holder.id !== current.id) throw emailInUse();
      await tx.teacher.update({ where: { id: current.id }, data: { ...data, role: roleFor(current.role) } });
      return current.id;
    }
    if (link) {
      if (holder && holder.id !== link) throw emailInUse();
      const target = await tx.teacher.findUnique({ where: { id: link }, select: { id: true, identityId: true, role: true } });
      if (!target || target.identityId) throw linkInvalid();
      await tx.teacher.update({ where: { id: target.id }, data: { ...data, role: roleFor(target.role), identityId } });
      return target.id;
    }
    if (holder) throw emailInUse();
    return (await tx.teacher.create({ data: { ...data, role: roleFor(), identityId, passwordHash: unusablePasswordHash() }, select: { id: true } })).id;
  }

  /** Full-state upsert of one roster class: lead teacher (owner), co-teachers (members), active and removed students. */
  async putClass(rosterClassId: string, body: ClassPush): Promise<{ localId: string | null }> {
    const teacherIdentities = [...new Set(body.teachers.map((row) => row.identityId))];
    const studentIdentities = [...new Set(body.studentIds)];
    const [teacherRows, studentRows] = await Promise.all([
      this.prisma.teacher.findMany({ where: { identityId: { in: teacherIdentities } }, select: { id: true, identityId: true } }),
      this.prisma.student.findMany({ where: { identityId: { in: studentIdentities } }, select: { id: true, identityId: true } }),
    ]);
    const teacherIds = new Map(teacherRows.map((row) => [row.identityId!, row.id]));
    const studentIdsByIdentity = new Map(studentRows.map((row) => [row.identityId!, row.id]));
    const missing = [...teacherIdentities.filter((id) => !teacherIds.has(id)), ...studentIdentities.filter((id) => !studentIdsByIdentity.has(id))];
    if (missing.length) throw new ConflictException({ code: 'UNKNOWN_IDENTITY', identityIds: missing, message: 'Push these identities first' });

    const classId = await withStudentTransaction(this.prisma, async (tx) => {
      const existing = await tx.class.findUnique({ where: { rosterClassId }, select: { id: true, createdBy: true } });
      // A class closed on this platform that never ran here: nothing to create or close.
      if (!existing && !body.enabled) return null;
      const lead = body.teachers.find((row) => row.lead);
      const ownerId = lead ? teacherIds.get(lead.identityId)! : existing?.createdBy ?? (teacherIdentities[0] ? teacherIds.get(teacherIdentities[0])! : undefined);
      if (!ownerId) throw new UnprocessableEntityException({ code: 'CLASS_WITHOUT_TEACHER', message: 'A class needs at least one teacher' });

      const fields = { name: body.name, createdBy: ownerId, platformEnabled: body.enabled, deletedAt: null };
      const classroom = existing
        ? await tx.class.update({ where: { id: existing.id }, data: fields, select: { id: true } })
        : await tx.class.create({ data: { ...fields, rosterClassId }, select: { id: true } });
      const classId = classroom.id;

      // Writing grants class access through teacher_classes: exactly the pushed teachers, the lead as owner.
      const teachers = teacherIdentities.map((id) => teacherIds.get(id)!);
      const owners = lead ? [ownerId] : [];
      await tx.teacherClass.deleteMany({ where: { classId, teacherId: { notIn: teachers } } });
      for (const teacherId of teachers) {
        const role = owners.includes(teacherId) ? 'owner' : 'member';
        await tx.teacherClass.upsert({ where: { teacherId_classId: { teacherId, classId } }, update: { role }, create: { teacherId, classId, role } });
      }

      const students = studentIdentities.map((id) => studentIdsByIdentity.get(id)!);
      const dropped = (await tx.studentClass.findMany({ where: { classId, removedAt: null, studentId: { notIn: students } }, select: { studentId: true } })).map((row) => row.studentId);
      if (dropped.length) {
        // Same effect as the removed "remove student from class" route; credits were never touched there.
        await tx.studentClass.updateMany({ where: { classId, studentId: { in: dropped }, removedAt: null }, data: { removedAt: new Date() } });
        await tx.examSession.updateMany({ where: { classId, studentId: { in: dropped }, status: { in: OPEN_SESSIONS } }, data: { status: 'cancelled', resultFlag: 'class_access_removed' } });
      }
      if (!body.enabled) {
        // Same effect on open work as the removed class delete route, without deleting the class: history stays readable.
        await tx.examSession.updateMany({ where: { classId, status: { in: OPEN_SESSIONS } }, data: { status: 'cancelled', resultFlag: 'class_platform_closed' } });
      }
      if (students.length) {
        await tx.studentClass.createMany({ data: students.map((studentId) => ({ classId, studentId })), skipDuplicates: true });
        await tx.studentClass.updateMany({ where: { classId, studentId: { in: students }, removedAt: { not: null } }, data: { removedAt: null } });
        const preserve = new Set(body.preserveSchoolFor);
        const sameSchool = studentIdentities.filter(id => !preserve.has(id)).map(id => studentIdsByIdentity.get(id)!);
        await tx.student.updateMany({ where: { id: { in: sameSchool }, schoolName: { not: body.schoolName } }, data: { schoolName: body.schoolName } });
      }
      return classId;
    });
    return { localId: classId === null ? null : String(classId) };
  }
}
