import { BadRequestException, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

import {
  canManageClass,
  canSeeSchool,
  classPlatforms,
  missingTeacherPlatforms,
  platformAccess,
  type Actor,
  type Platform,
} from '../access/rules.js';
import { DEFAULT_STUDENT_PASSWORD } from '../auth/default-password.js';
import { forbidden, conflict, isUuid, notFound, parseInput } from '../http-errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { enqueueClass, enqueueIdentity, type Db } from '../sync/outbox.js';
import { serializable, uniqueOr409 } from '../tx.js';
import { planImport, STUDENT_NUMBER, studentAccount, type ExistingAccount } from './import.js';
import { buildTree, type TreeSchool } from './tree.js';

const BCRYPT_COST = 12;
const TX = { timeout: 60_000 };

const nameSchema = z.string().trim().min(1).max(100);
const studentNumberSchema = z.string().trim().regex(STUDENT_NUMBER);
const schoolCodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/);

const createSchoolSchema = z.object({ name: nameSchema, speakingDefault: z.boolean(), writingDefault: z.boolean() });
const updateSchoolSchema = z.object({ name: nameSchema.optional(), speakingDefault: z.boolean().optional(), writingDefault: z.boolean().optional() });
const platformsSchema = z.object({ speakingOverride: z.boolean().nullable(), writingOverride: z.boolean().nullable() });
const moveSchema = z.object({ schoolId: z.string(), studentNumber: studentNumberSchema });
const moveClassSchema = z.object({ schoolId: z.string() });
const moveTeacherSchema = z.object({ fromSchoolId: z.string(), toSchoolId: z.string() });
const createClassSchema =z.object({ schoolId: z.string(), name: nameSchema });
const renameSchema = z.object({ name: nameSchema });
const leadSchema = z.object({ lead: z.boolean() });
const studentSchema = z.object({ studentNumber: studentNumberSchema, name: nameSchema });
const importSchema = z.object({ rows: z.array(z.object({ studentNumber: z.string(), name: nameSchema })).max(1000) });

const classInclude = {
  school: { include: { teachers: { select: { teacherId: true } } } },
  teachers: { include: { teacher: { select: { id: true, name: true } } } },
  links: { select: { platform: true, localId: true } },
} satisfies Prisma.RosterClassInclude;
type LoadedClass = Prisma.RosterClassGetPayload<{ include: typeof classInclude }>;

export interface ClassDetail {
  id: string;
  name: string;
  schoolId: string;
  platforms: Platform[];
  speakingOverride: boolean | null;
  writingOverride: boolean | null;
  /** The platform's own class id, for its credit APIs. null until a push succeeded. */
  speakingLocalId: string | null;
  writingLocalId: string | null;
  teachers: { id: string; name: string; lead: boolean }[];
  students: { id: string; account: string; name: string; platforms: Platform[] }[];
}

@Injectable()
export class RosterService {
  constructor(private readonly db: PrismaService) {}

  // ---- visibility -------------------------------------------------------

  /** 404 when the class is missing or invisible, 403 for a same-school class the teacher does not teach. */
  private async loadClass(actor: Actor, id: string, db: Db = this.db): Promise<LoadedClass> {
    if (!isUuid(id)) throw notFound();
    const cls = await db.rosterClass.findFirst({ where: { id, deletedAt: null }, include: classInclude });
    if (!cls) throw notFound();
    if (actor.role === 'ADMIN') return cls;
    if (actor.role !== 'TEACHER' || !canSeeSchool(actor, cls.school.teachers.map((t) => t.teacherId))) throw notFound();
    if (!canManageClass(actor, { teacherIds: cls.teachers.map((t) => t.teacherId) })) throw forbidden('NOT_CLASS_TEACHER');
    return cls;
  }

  /** Deleting the class and lead changes belong to an admin or a lead teacher of the class. */
  private isLead(actor: Actor, cls: LoadedClass): boolean {
    return actor.role === 'ADMIN' || cls.teachers.some((t) => t.teacherId === actor.id && t.lead);
  }

  private async managedStudent(actor: Actor, studentId: string) {
    if (!isUuid(studentId)) throw notFound();
    const student = await this.db.identity.findFirst({ where: { id: studentId, role: 'STUDENT' } });
    if (!student) throw notFound();
    if (actor.role === 'ADMIN') return student;
    const shared =
      actor.role === 'TEACHER' &&
      (await this.db.rosterClassStudent.count({
        where: { studentId, removedAt: null, class: { deletedAt: null, teachers: { some: { teacherId: actor.id } } } },
      }));
    if (!shared) throw notFound();
    return student;
  }

  private async schoolOrThrow(id: string, db: Db = this.db) {
    if (!isUuid(id)) throw notFound();
    const school = await db.school.findUnique({ where: { id } });
    if (!school) throw notFound();
    return school;
  }

  /** Queue the classes, their teachers and their active students for a push. */
  private async touch(tx: Db, classIds: string[], extraIdentityIds: string[] = []): Promise<void> {
    const people = new Set(extraIdentityIds);
    for (const classId of classIds) {
      await enqueueClass(tx, classId);
      const [teachers, students] = await Promise.all([
        tx.rosterClassTeacher.findMany({ where: { classId }, select: { teacherId: true } }),
        tx.rosterClassStudent.findMany({ where: { classId, removedAt: null }, select: { studentId: true } }),
      ]);
      teachers.forEach((t) => people.add(t.teacherId));
      students.forEach((s) => people.add(s.studentId));
    }
    for (const id of people) await enqueueIdentity(tx, id);
  }

  // ---- tree and class detail -------------------------------------------

  async tree(actor: Actor): Promise<TreeSchool[]> {
    if (actor.role === 'STUDENT') throw forbidden('FORBIDDEN');
    const schools = await this.db.school.findMany({
      where: actor.role === 'TEACHER' ? { teachers: { some: { teacherId: actor.id } } } : {},
      orderBy: { name: 'asc' },
      include: {
        teachers: { include: { teacher: { select: { id: true, name: true, account: true } } } },
        classes: {
          where: { deletedAt: null },
          orderBy: { name: 'asc' },
          include: {
            teachers: { include: { teacher: { select: { id: true, name: true } } } },
            students: { where: { removedAt: null }, select: { studentId: true } },
          },
        },
      },
    });
    return buildTree(
      actor,
      schools.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        speakingDefault: s.speakingDefault,
        writingDefault: s.writingDefault,
        teachers: s.teachers.map((t) => t.teacher).sort((a, b) => a.name.localeCompare(b.name)),
        classes: s.classes.map((c) => ({
          id: c.id,
          name: c.name,
          speakingOverride: c.speakingOverride,
          writingOverride: c.writingOverride,
          teachers: c.teachers.map((t) => ({ id: t.teacher.id, name: t.teacher.name, lead: t.lead })),
          studentIds: c.students.map((x) => x.studentId),
        })),
      })),
    );
  }

  /** Candidates for co-teaching: admins see any school, a teacher only schools they belong to (else 404). */
  async schoolTeachers(actor: Actor, schoolId: string) {
    if (actor.role === 'STUDENT') throw forbidden('FORBIDDEN');
    const school = await this.schoolOrThrow(schoolId);
    const rows = await this.db.schoolTeacher.findMany({
      where: { schoolId: school.id },
      include: { teacher: { select: { id: true, name: true, speakingEnabled: true, writingEnabled: true, disabledAt: true } } },
    });
    if (actor.role === 'TEACHER' && !canSeeSchool(actor, rows.map((r) => r.teacherId))) throw notFound();
    return rows
      .filter((r) => !r.teacher.disabledAt)
      .map((r) => ({ id: r.teacher.id, name: r.teacher.name, speakingEnabled: r.teacher.speakingEnabled, writingEnabled: r.teacher.writingEnabled }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getClass(actor: Actor, id: string): Promise<ClassDetail> {
    const cls = await this.loadClass(actor, id);
    const members = await this.db.rosterClassStudent.findMany({
      where: { classId: cls.id, removedAt: null },
      include: {
        student: { include: { classStudents: { where: { removedAt: null, class: { deletedAt: null } }, include: { class: { include: { school: true } } } } } },
      },
    });
    return {
      id: cls.id,
      name: cls.name,
      schoolId: cls.schoolId,
      platforms: classPlatforms(cls, cls.school),
      speakingOverride: cls.speakingOverride,
      writingOverride: cls.writingOverride,
      speakingLocalId: cls.links.find((l) => l.platform === 'speaking')?.localId ?? null,
      writingLocalId: cls.links.find((l) => l.platform === 'writing')?.localId ?? null,
      teachers: cls.teachers.map((t) => ({ id: t.teacher.id, name: t.teacher.name, lead: t.lead })),
      students: members
        .map((m) => ({
          id: m.student.id,
          account: m.student.account,
          name: m.student.name,
          platforms: platformAccess(
            m.student,
            m.student.classStudents.map((cs) => ({ platforms: classPlatforms(cs.class, cs.class.school) })),
          ),
        }))
        .sort((a, b) => a.account.localeCompare(b.account)),
    };
  }

  // ---- schools (admin) --------------------------------------------------

  async createSchool(input: unknown) {
    const code = schoolCodeSchema.safeParse((input as { code?: unknown } | null)?.code);
    if (!code.success) throw new BadRequestException({ code: 'INVALID_SCHOOL_CODE' });
    const data = parseInput(createSchoolSchema, input);
    const taken = await this.db.school.findFirst({ where: { OR: [{ code: code.data }, { name: data.name }] } });
    if (taken) throw conflict('SCHOOL_EXISTS');
    return uniqueOr409('SCHOOL_EXISTS', () => this.db.school.create({ data: { ...data, code: code.data } }));
  }

  async updateSchool(id: string, input: unknown) {
    if (!isUuid(id)) throw notFound();
    const data = parseInput(updateSchoolSchema, input);
    return uniqueOr409('SCHOOL_EXISTS', () =>
      serializable(this.db, async (tx) => {
        const school = await this.schoolOrThrow(id, tx);
        if (data.name && data.name !== school.name && (await tx.school.findFirst({ where: { name: data.name } }))) throw conflict('SCHOOL_EXISTS');
        const next = { ...school, ...data };
        const classes = await tx.rosterClass.findMany({ where: { schoolId: id, deletedAt: null }, include: { teachers: { include: { teacher: true } } } });
        await this.assertTeachersCover(
          classes.map((c) => ({ id: c.id, platforms: classPlatforms(c, next), teachers: c.teachers.map((t) => t.teacher) })),
        );
        const updated = await tx.school.update({ where: { id }, data });
        await this.touch(tx, classes.map((c) => c.id));
        return updated;
      }),
    );
  }

  /**
   * Admin only. Only an empty school goes: no student, and no class at all, since a deleted
   * class still carries its history. Teacher memberships go with the school, the accounts stay.
   */
  async deleteSchool(id: string) {
    if (!isUuid(id)) throw notFound();
    return serializable(this.db, async (tx) => {
      await this.schoolOrThrow(id, tx);
      const [classes, students] = await Promise.all([
        tx.rosterClass.count({ where: { schoolId: id } }),
        tx.identity.count({ where: { schoolId: id } }),
      ]);
      if (classes || students) throw conflict('SCHOOL_NOT_EMPTY');
      const members = await tx.schoolTeacher.findMany({ where: { schoolId: id }, select: { teacherId: true } });
      await tx.school.delete({ where: { id } });
      for (const m of members) await enqueueIdentity(tx, m.teacherId);
      return { id };
    });
  }

  /** Every teacher must have each platform the class enables; reports the first failure set. */
  private async assertTeachersCover(
    classes: { id: string; platforms: Platform[]; teachers: { id: string; role: string; speakingEnabled: boolean; writingEnabled: boolean }[] }[],
  ) {
    const missing = new Set<Platform>();
    const teacherIds = new Set<string>();
    const classIds = new Set<string>();
    for (const c of classes) {
      for (const t of c.teachers) {
        if (t.role !== 'TEACHER') continue;
        const lacks = missingTeacherPlatforms(t, c.platforms);
        if (!lacks.length) continue;
        lacks.forEach((p) => missing.add(p));
        teacherIds.add(t.id);
        classIds.add(c.id);
      }
    }
    if (!missing.size) return;
    throw forbidden('TEACHER_PLATFORM_MISSING', {
      missing: (['speaking', 'writing'] as Platform[]).filter((p) => missing.has(p)),
      teacherIds: [...teacherIds],
      ...(classes.length > 1 ? { classIds: [...classIds] } : {}),
    });
  }

  async addSchoolTeacher(schoolId: string, teacherId: string) {
    await this.schoolOrThrow(schoolId);
    if (!isUuid(teacherId) || !(await this.db.identity.findFirst({ where: { id: teacherId, role: 'TEACHER' } }))) throw notFound();
    await this.db.schoolTeacher.upsert({
      where: { schoolId_teacherId: { schoolId, teacherId } },
      create: { schoolId, teacherId },
      update: {},
    });
    return { schoolId, teacherId };
  }

  async removeSchoolTeacher(schoolId: string, teacherId: string) {
    await this.schoolOrThrow(schoolId);
    if (!isUuid(teacherId)) throw notFound();
    const teaching = await this.db.rosterClass.findMany({
      where: { schoolId, deletedAt: null, teachers: { some: { teacherId } } },
      select: { id: true },
    });
    if (teaching.length) throw conflict('TEACHER_HAS_CLASSES', { classIds: teaching.map((c) => c.id) });
    await this.db.schoolTeacher.deleteMany({ where: { schoolId, teacherId } });
    return { schoolId, teacherId };
  }

  async setClassPlatforms(classId: string, input: unknown) {
    if (!isUuid(classId)) throw notFound();
    const data = parseInput(platformsSchema, input);
    return serializable(this.db, async (tx) => {
      const cls = await tx.rosterClass.findFirst({
        where: { id: classId, deletedAt: null },
        include: { school: true, teachers: { include: { teacher: true } } },
      });
      if (!cls) throw notFound();
      await this.assertTeachersCover([{ id: cls.id, platforms: classPlatforms(data, cls.school), teachers: cls.teachers.map((t) => t.teacher) }]);
      await tx.rosterClass.update({ where: { id: classId }, data });
      await this.touch(tx, [classId]);
      return { id: classId, platforms: classPlatforms(data, cls.school), ...data };
    });
  }

  // ---- classes ----------------------------------------------------------

  async createClass(actor: Actor, input: unknown) {
    const data = parseInput(createClassSchema, input);
    if (actor.role === 'STUDENT') throw forbidden('FORBIDDEN');
    return serializable(this.db, async (tx) => {
      const school = await this.schoolOrThrow(data.schoolId, tx);
      const teaches = actor.role === 'TEACHER';
      if (teaches) {
        const members = await tx.schoolTeacher.findMany({ where: { schoolId: school.id }, select: { teacherId: true } });
        if (!canSeeSchool(actor, members.map((m) => m.teacherId))) throw notFound();
        const creator = await tx.identity.findUniqueOrThrow({ where: { id: actor.id } });
        const missing = missingTeacherPlatforms(creator, classPlatforms({ speakingOverride: null, writingOverride: null }, school));
        if (missing.length) throw forbidden('TEACHER_PLATFORM_MISSING', { missing });
      }
      const cls = await tx.rosterClass.create({
        data: {
          schoolId: school.id,
          name: data.name,
          createdBy: actor.id,
          ...(teaches ? { teachers: { create: { teacherId: actor.id, lead: true } } } : {}),
        },
      });
      await this.touch(tx, [cls.id]);
      return cls;
    });
  }

  async updateClass(actor: Actor, id: string, input: unknown) {
    const cls = await this.loadClass(actor, id);
    const data = parseInput(renameSchema, input);
    await this.db.$transaction(async (tx) => {
      await tx.rosterClass.update({ where: { id: cls.id }, data });
      await enqueueClass(tx, cls.id);
    });
    return { id: cls.id, name: data.name };
  }

  async deleteClass(actor: Actor, id: string) {
    const cls = await this.loadClass(actor, id);
    if (!this.isLead(actor, cls)) throw forbidden('LEAD_ONLY');
    await this.db.$transaction(async (tx) => {
      await tx.rosterClass.update({ where: { id: cls.id }, data: { deletedAt: new Date() } });
      await this.touch(tx, [cls.id]);
    }, TX);
    return { id: cls.id };
  }

  async putClassTeacher(actor: Actor, classId: string, teacherId: string, input: unknown) {
    const { lead } = parseInput(leadSchema, input);
    return serializable(this.db, async (tx) => {
      const cls = await this.loadClass(actor, classId, tx);
      // A co-teacher may only add non-lead co-teachers; any lead change needs a lead.
      if (!this.isLead(actor, cls) && (lead || cls.teachers.some((t) => t.teacherId === teacherId && t.lead))) throw forbidden('LEAD_ONLY');
      if (!isUuid(teacherId)) throw notFound();
      const teacher = await tx.identity.findFirst({ where: { id: teacherId, role: 'TEACHER', disabledAt: null } });
      if (!teacher) throw notFound();
      if (!cls.school.teachers.some((t) => t.teacherId === teacherId)) throw forbidden('TEACHER_NOT_IN_SCHOOL');
      const missing = missingTeacherPlatforms(teacher, classPlatforms(cls, cls.school));
      if (missing.length) throw forbidden('TEACHER_PLATFORM_MISSING', { missing });
      const current = cls.teachers.find((t) => t.teacherId === teacherId);
      if (current?.lead && !lead && !cls.teachers.some((t) => t.lead && t.teacherId !== teacherId)) throw conflict('LAST_LEAD');
      await tx.rosterClassTeacher.upsert({
        where: { classId_teacherId: { classId, teacherId } },
        create: { classId, teacherId, lead },
        update: { lead },
      });
      await this.touch(tx, [classId], [teacherId]);
      return { classId, teacherId, lead };
    });
  }

  async removeClassTeacher(actor: Actor, classId: string, teacherId: string) {
    return serializable(this.db, async (tx) => {
      const cls = await this.loadClass(actor, classId, tx);
      if (!this.isLead(actor, cls) && teacherId !== actor.id) throw forbidden('LEAD_ONLY');
      const current = cls.teachers.find((t) => t.teacherId === teacherId);
      if (!current) throw notFound();
      if (current.lead && !cls.teachers.some((t) => t.lead && t.teacherId !== teacherId)) throw conflict('LAST_LEAD');
      await tx.rosterClassTeacher.delete({ where: { classId_teacherId: { classId, teacherId } } });
      await this.touch(tx, [classId], [teacherId]);
      return { classId, teacherId };
    });
  }

  // ---- students ---------------------------------------------------------

  /** Case-insensitive: identities and aliases that already use one of these accounts. */
  private async lookupAccounts(accounts: string[]) {
    const [identities, aliases] = await Promise.all([
      this.db.identity.findMany({
        where: { account: { in: accounts, mode: 'insensitive' } },
        select: { id: true, account: true, schoolId: true, role: true },
      }),
      this.db.accountAlias.findMany({ where: { account: { in: accounts, mode: 'insensitive' } }, select: { account: true } }),
    ]);
    const existing = new Map<string, ExistingAccount>(identities.map((i) => [i.account.toUpperCase(), { id: i.id, schoolId: i.schoolId, role: i.role }]));
    return { existing, aliases: new Set(aliases.map((a) => a.account.toUpperCase())) };
  }

  async createStudent(actor: Actor, classId: string, input: unknown) {
    const cls = await this.loadClass(actor, classId);
    const data = parseInput(studentSchema, input);
    const account = studentAccount(cls.school.code, data.studentNumber);
    const { existing, aliases } = await this.lookupAccounts([account]);
    if (existing.has(account) || aliases.has(account)) throw conflict('ACCOUNT_TAKEN');
    const passwordHash = await bcrypt.hash(DEFAULT_STUDENT_PASSWORD, BCRYPT_COST);
    return uniqueOr409('ACCOUNT_TAKEN', () => this.db.$transaction(async (tx) => {
      const student = await tx.identity.create({
        data: { role: 'STUDENT', account, name: data.name, passwordHash, mustChangePassword: true, schoolId: cls.schoolId, classStudents: { create: { classId } } },
      });
      await this.touch(tx, [classId], [student.id]);
      return { id: student.id, account: student.account, name: student.name };
    }, TX));
  }

  async importStudents(actor: Actor, classId: string, input: unknown) {
    const cls = await this.loadClass(actor, classId);
    const data = parseInput(importSchema, input);
    const accounts = data.rows.flatMap((r) => (STUDENT_NUMBER.test(r.studentNumber.trim()) ? [studentAccount(cls.school.code, r.studentNumber.trim())] : []));
    const { existing, aliases } = await this.lookupAccounts(accounts);
    const plan = planImport(cls.school, data.rows, existing, aliases);
    // One hash for the shared default password: each student has to replace it at the first sign-in.
    const passwordHash = plan.creates.length ? await bcrypt.hash(DEFAULT_STUDENT_PASSWORD, BCRYPT_COST) : '';
    await this.db.$transaction(async (tx) => {
      const ids: string[] = [];
      for (const c of plan.creates) {
        const created = await tx.identity.create({
          data: { role: 'STUDENT', account: c.account, name: c.name, passwordHash, mustChangePassword: true, schoolId: cls.schoolId },
        });
        ids.push(created.id);
      }
      for (const u of plan.updates) {
        await tx.identity.update({ where: { id: u.identityId }, data: { name: u.name } });
        ids.push(u.identityId);
      }
      for (const studentId of ids) {
        await tx.rosterClassStudent.upsert({
          where: { classId_studentId: { classId, studentId } },
          create: { classId, studentId },
          update: { removedAt: null },
        });
      }
      if (ids.length) await this.touch(tx, [classId], ids);
    }, TX);
    return { created: plan.creates.length, updated: plan.updates.length, rejected: plan.rejected };
  }

  async updateStudent(actor: Actor, studentId: string, input: unknown) {
    const student = await this.managedStudent(actor, studentId);
    const data = parseInput(renameSchema, input);
    await this.db.$transaction(async (tx) => {
      await tx.identity.update({ where: { id: student.id }, data });
      await enqueueIdentity(tx, student.id);
    });
    return { id: student.id, account: student.account, name: data.name };
  }

  async removeStudent(actor: Actor, classId: string, studentId: string) {
    const cls = await this.loadClass(actor, classId);
    if (!isUuid(studentId)) throw notFound();
    await this.db.$transaction(async (tx) => {
      const removed = await tx.rosterClassStudent.updateMany({ where: { classId: cls.id, studentId, removedAt: null }, data: { removedAt: new Date() } });
      if (!removed.count) throw notFound();
      await this.touch(tx, [cls.id], [studentId]);
    }, TX);
    return { classId, studentId };
  }

  /** Back to the default password; the student chooses a new one at the next sign-in. */
  async resetPassword(actor: Actor, studentId: string) {
    const student = await this.managedStudent(actor, studentId);
    const passwordHash = await bcrypt.hash(DEFAULT_STUDENT_PASSWORD, BCRYPT_COST);
    await this.db.$transaction(async (tx) => {
      await tx.identity.update({ where: { id: student.id }, data: { passwordHash, mustChangePassword: true, authVersion: { increment: 1 } } });
      const now = new Date();
      await tx.refreshToken.updateMany({ where: { identityId: student.id, revokedAt: null }, data: { revokedAt: now } });
      await tx.passwordRequest.updateMany({ where: { studentId: student.id, resolvedAt: null }, data: { resolvedAt: now, resolvedBy: actor.id } });
      await enqueueIdentity(tx, student.id);
    });
    return { id: student.id };
  }

  /** Admin only. The new school code and number form the account; the old one stays as an alias. */
  async moveStudent(studentId: string, input: unknown) {
    if (!isUuid(studentId)) throw notFound();
    const student = await this.db.identity.findFirst({ where: { id: studentId, role: 'STUDENT' } });
    if (!student) throw notFound();
    const data = parseInput(moveSchema, input);
    const school = await this.schoolOrThrow(data.schoolId);
    const account = studentAccount(school.code, data.studentNumber);
    const { existing, aliases } = await this.lookupAccounts([account]);
    const holder = existing.get(account);
    if ((holder && holder.id !== student.id) || aliases.has(account)) {
      const ownAlias = aliases.has(account) && (await this.db.accountAlias.findFirst({ where: { account, identityId: student.id } }));
      if (!ownAlias) throw conflict('ACCOUNT_TAKEN');
    }
    const memberships = await this.db.rosterClassStudent.findMany({ where: { studentId, removedAt: null }, select: { classId: true } });
    const sameSchool = student.schoolId === school.id;
    await this.db.$transaction(async (tx) => {
      if (account !== student.account) {
        await tx.accountAlias.deleteMany({ where: { account, identityId: student.id } });
        await tx.accountAlias.upsert({ where: { account: student.account }, create: { account: student.account, identityId: student.id }, update: {} });
      }
      await tx.identity.update({ where: { id: studentId }, data: { account, schoolId: school.id } });
      // Classes belong to one school, so a move to another school ends the old memberships.
      // A same-school move only changes the account.
      if (!sameSchool) await tx.rosterClassStudent.updateMany({ where: { studentId, removedAt: null }, data: { removedAt: new Date() } });
      for (const m of memberships) await enqueueClass(tx, m.classId);
      await enqueueIdentity(tx, studentId);
    }, TX);
    return { id: studentId, account, schoolId: school.id };
  }

  // ---- moving classes and teachers between schools ----------------------

  /** Admin only. The class moves with its students; its teachers join the new school too. */
  async moveClass(classId: string, input: unknown) {
    if (!isUuid(classId)) throw notFound();
    const { schoolId } = parseInput(moveClassSchema, input);
    return serializable(this.db, async (tx) => {
      const school = await this.schoolOrThrow(schoolId, tx);
      if (!(await tx.rosterClass.findFirst({ where: { id: classId, deletedAt: null }, select: { id: true } }))) throw notFound();
      await this.relocateClasses(tx, [classId], school);
      return { id: classId, schoolId: school.id };
    });
  }

  /** Admin only. Every class the teacher teaches in the old school moves along, then the teacher leaves it. */
  async moveTeacher(teacherId: string, input: unknown) {
    if (!isUuid(teacherId)) throw notFound();
    const data = parseInput(moveTeacherSchema, input);
    if (data.fromSchoolId === data.toSchoolId) throw new BadRequestException({ code: 'INVALID_INPUT' });
    return serializable(this.db, async (tx) => {
      const [from, to] = [await this.schoolOrThrow(data.fromSchoolId, tx), await this.schoolOrThrow(data.toSchoolId, tx)];
      const member = await tx.schoolTeacher.findUnique({ where: { schoolId_teacherId: { schoolId: from.id, teacherId } } });
      if (!member) throw notFound();
      const classes = await tx.rosterClass.findMany({
        where: { schoolId: from.id, deletedAt: null, teachers: { some: { teacherId } } },
        select: { id: true },
      });
      await this.relocateClasses(tx, classes.map((c) => c.id), to);
      await tx.schoolTeacher.upsert({
        where: { schoolId_teacherId: { schoolId: to.id, teacherId } },
        create: { schoolId: to.id, teacherId },
        update: {},
      });
      await tx.schoolTeacher.delete({ where: { schoolId_teacherId: { schoolId: from.id, teacherId } } });
      await enqueueIdentity(tx, teacherId);
      return { teacherId, schoolId: to.id, classIds: classes.map((c) => c.id) };
    });
  }

  /**
   * Moves live classes into `school`. A student belongs to one school, so every active student
   * moves too: the account takes the new school code and the old one stays as an alias.
   * Refuses when a student is also in a class that stays behind, or a new account is taken.
   */
  private async relocateClasses(tx: Db, classIds: string[], school: { id: string; code: string; speakingDefault: boolean; writingDefault: boolean }) {
    const classes = (
      await tx.rosterClass.findMany({
        where: { id: { in: classIds }, deletedAt: null },
        include: {
          school: { select: { code: true } },
          teachers: { include: { teacher: true } },
          students: { where: { removedAt: null }, include: { student: { select: { id: true, account: true, name: true } } } },
        },
      })
    ).filter((c) => c.schoolId !== school.id);
    if (!classes.length) return;
    const movingIds = classes.map((c) => c.id);

    await this.assertTeachersCover(classes.map((c) => ({ id: c.id, platforms: classPlatforms(c, school), teachers: c.teachers.map((t) => t.teacher) })));

    const students = new Map<string, { id: string; account: string; name: string; next: string }>();
    for (const c of classes) {
      for (const { student } of c.students) {
        const prefix = `${c.school.code}-`.toUpperCase();
        const number = student.account.toUpperCase().startsWith(prefix) ? student.account.slice(prefix.length) : student.account.slice(student.account.indexOf('-') + 1);
        students.set(student.id, { ...student, next: studentAccount(school.code, number) });
      }
    }
    const ids = [...students.keys()];

    const elsewhere = await tx.rosterClassStudent.findMany({
      where: { studentId: { in: ids }, removedAt: null, classId: { notIn: movingIds }, class: { deletedAt: null } },
      select: { studentId: true },
    });
    if (elsewhere.length) {
      const names = [...new Set(elsewhere.map((e) => students.get(e.studentId)?.name ?? ''))];
      throw conflict('STUDENT_IN_OTHER_CLASS', { students: names.slice(0, 10), count: names.length });
    }

    const wanted = [...students.values()].filter((s) => s.next !== s.account.toUpperCase()).map((s) => s.next);
    if (wanted.length) {
      const [holders, aliases] = await Promise.all([
        tx.identity.findMany({ where: { account: { in: wanted, mode: 'insensitive' }, id: { notIn: ids } }, select: { account: true } }),
        tx.accountAlias.findMany({ where: { account: { in: wanted, mode: 'insensitive' } }, select: { account: true, identityId: true } }),
      ]);
      const taken = [
        ...holders.map((h) => h.account),
        ...aliases.filter((a) => students.get(a.identityId)?.next.toUpperCase() !== a.account.toUpperCase()).map((a) => a.account),
      ];
      if (taken.length) throw conflict('ACCOUNT_TAKEN', { accounts: [...new Set(taken)].slice(0, 10) });
    }

    for (const s of students.values()) {
      if (s.next !== s.account) {
        await tx.accountAlias.deleteMany({ where: { account: s.next, identityId: s.id } });
        await tx.accountAlias.upsert({ where: { account: s.account }, create: { account: s.account, identityId: s.id }, update: {} });
      }
      await tx.identity.update({ where: { id: s.id }, data: { account: s.next, schoolId: school.id } });
    }
    for (const teacherId of new Set(classes.flatMap((c) => c.teachers.map((t) => t.teacherId)))) {
      await tx.schoolTeacher.upsert({
        where: { schoolId_teacherId: { schoolId: school.id, teacherId } },
        create: { schoolId: school.id, teacherId },
        update: {},
      });
    }
    await tx.rosterClass.updateMany({ where: { id: { in: movingIds } }, data: { schoolId: school.id } });
    await this.touch(tx, movingIds);
  }

  // ---- password requests ------------------------------------------------

  /** Public and silent: nothing here reveals whether the account exists. */
  async requestPassword(account: unknown): Promise<void> {
    const value = typeof account === 'string' ? account.trim() : '';
    if (!value || value.length > 100) return;
    const found =
      (await this.db.identity.findFirst({ where: { account: { equals: value, mode: 'insensitive' } } })) ??
      (await this.db.accountAlias.findFirst({ where: { account: { equals: value, mode: 'insensitive' } }, include: { identity: true } }))?.identity;
    if (!found || found.role !== 'STUDENT' || found.disabledAt) return;
    const open = await this.db.passwordRequest.findFirst({ where: { studentId: found.id, resolvedAt: null } });
    if (!open) await this.db.passwordRequest.create({ data: { studentId: found.id } });
  }

  async listPasswordRequests(actor: Actor) {
    if (actor.role === 'STUDENT') throw forbidden('FORBIDDEN');
    // A teacher sees only classes they teach, never the names of other teachers' classes.
    const visibleClass: Prisma.RosterClassWhereInput =
      actor.role === 'TEACHER' ? { deletedAt: null, teachers: { some: { teacherId: actor.id } } } : { deletedAt: null };
    const rows = await this.db.passwordRequest.findMany({
      where: {
        resolvedAt: null,
        ...(actor.role === 'TEACHER' ? { student: { classStudents: { some: { removedAt: null, class: visibleClass } } } } : {}),
      },
      orderBy: { createdAt: 'asc' },
      include: {
        student: { include: { classStudents: { where: { removedAt: null, class: visibleClass }, include: { class: { select: { id: true, name: true } } } } } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      account: r.student.account,
      name: r.student.name,
      createdAt: r.createdAt,
      classes: r.student.classStudents.map((cs) => cs.class),
    }));
  }
}
