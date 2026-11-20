import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { STUDENT_PRIVATE_FIELDS } from '../auth/public-student';
import { teacherSessionWhere } from '../auth/session-access';
import { PrismaService } from '../prisma/prisma.service';
import { retireStudentAccounts, withStudentTransaction } from '../students/student-retirement';
import {
  ensureClassAccess,
  ensureClassManageAccess,
  isAdminRole,
  type TeacherActor,
} from '../auth/access';

@Injectable()
export class ClassesService {
  constructor(private prisma: PrismaService) {}

  private async deleteOrphanStudents(tx: Prisma.TransactionClient, candidateStudentIds: number[], actorId: number) {
    if (candidateStudentIds.length === 0) {
      return 0;
    }
    const uniqueStudentIds = [...new Set(candidateStudentIds)];
    const remainingClassCounts = await tx.studentClass.groupBy({
      by: ['studentId'],
      where: { studentId: { in: uniqueStudentIds }, removedAt: null, class: { deletedAt: null } },
      _count: { studentId: true },
    });
    const studentsStillAssigned = new Set(remainingClassCounts.map((row) => row.studentId));
    const orphanStudentIds = uniqueStudentIds.filter((studentId) => !studentsStillAssigned.has(studentId));
    if (orphanStudentIds.length === 0) {
      return 0;
    }
    return retireStudentAccounts(tx, orphanStudentIds, actorId);
  }

  async findAll(actor: TeacherActor, page?: number, limit?: number) {
    const where = { deletedAt: null, ...(isAdminRole(actor.role) ? {} : { teachers: { some: { teacherId: actor.id } } }) };
    const include = {
      _count: { select: { students: { where: { removedAt: null, student: { deletedAt: null } } } } },
      teachers: {
        include: { teacher: { select: { id: true, name: true, email: true } } },
      },
    };

    if (page === undefined && limit === undefined) {
      return this.prisma.class.findMany({ where, include });
    }

    const p = page || 1;
    const l = limit || 20;
    const skip = (p - 1) * l;

    const [items, total] = await Promise.all([
      this.prisma.class.findMany({
        where,
        include,
        skip,
        take: l,
      }),
      this.prisma.class.count({ where }),
    ]);

    return { items, total, page: p, limit: l, totalPages: Math.ceil(total / l) };
  }

  async findOptions(actor: TeacherActor, includeDeleted = false) {
    const where = { ...(includeDeleted ? {} : { deletedAt: null }), ...(isAdminRole(actor.role) ? {} : { teachers: { some: { teacherId: actor.id } } }) };
    return this.prisma.class.findMany({
      where,
      select: { id: true, name: true, deletedAt: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async findById(id: number, actor: TeacherActor) {
    await ensureClassAccess(this.prisma, actor, id);
    return this.prisma.class.findUnique({
      where: { id, deletedAt: null },
      include: {
        teachers: {
          include: {
            teacher: { select: { id: true, name: true, email: true, role: true } },
          },
          orderBy: [
            { role: 'asc' },
            { teacherId: 'asc' },
          ],
        },
        students: {
          where: { removedAt: null, student: { deletedAt: null } },
          include: {
            student: { omit: STUDENT_PRIVATE_FIELDS },
          },
        },
        _count: { select: { students: { where: { removedAt: null, student: { deletedAt: null } } } } },
      },
    });
  }

  async create(data: { name: string; description?: string }, teacherId: number) {
    return this.prisma.class.create({
      data: {
        name: data.name,
        description: data.description,
        createdBy: teacherId,
        teachers: {
          create: { teacherId, role: 'owner' },
        },
      },
    });
  }

  async bulkImport(rows: Array<{ name: string; description?: string }>, teacherId: number) {
    if (!Array.isArray(rows)) {
      throw new BadRequestException('匯入資料格式錯誤');
    }
    const teacher = await this.prisma.teacher.findUnique({
      where: { id: teacherId },
      select: { id: true },
    });
    if (!teacher) {
      throw new BadRequestException('匯入者帳號不存在，請重新登入後再試');
    }

    const normalized = rows
      .map((row) => ({
        name: String(row.name ?? '').trim(),
        description: String(row.description ?? '').trim(),
      }))
      .filter((row) => row.name.length > 0);
    if (normalized.length === 0) {
      throw new BadRequestException('沒有可匯入的班級資料');
    }

    const seen = new Set<string>();
    const uniqueRows = normalized.filter((row) => {
      const key = row.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const existing = await this.prisma.class.findMany({
      where: { name: { in: uniqueRows.map((row) => row.name) }, deletedAt: null },
      select: { id: true, name: true },
    });
    const existingByName = new Map(existing.map((row) => [row.name.toLowerCase(), row] as const));

    let created = 0;
    let updated = 0;
    const items: Array<{ id: number; name: string; action: 'created' | 'updated' }> = [];
    await this.prisma.$transaction(async (tx) => {
      for (const row of uniqueRows) {
        const found = existingByName.get(row.name.toLowerCase());
        if (found) {
          const updatedClass = await tx.class.update({
            where: { id: found.id },
            data: { description: row.description || null },
          });
          await tx.teacherClass.upsert({
            where: { teacherId_classId: { teacherId, classId: updatedClass.id } },
            update: { role: 'owner' },
            create: { teacherId, classId: updatedClass.id, role: 'owner' },
          });
          updated += 1;
          items.push({ id: updatedClass.id, name: updatedClass.name, action: 'updated' });
          continue;
        }

        const createdClass = await tx.class.create({
          data: {
            name: row.name,
            description: row.description || null,
            createdBy: teacherId,
          },
        });
        await tx.teacherClass.create({
          data: { teacherId, classId: createdClass.id, role: 'owner' },
        });
        created += 1;
        items.push({ id: createdClass.id, name: createdClass.name, action: 'created' });
      }
    });

    return {
      total: uniqueRows.length,
      created,
      updated,
      skippedDuplicates: normalized.length - uniqueRows.length,
      items,
    };
  }

  async update(id: number, data: { name?: string; description?: string }, actor: TeacherActor) {
    return withStudentTransaction(this.prisma, async tx => {
      await ensureClassManageAccess(tx, actor, id);
      return tx.class.update({ where: { id, deletedAt: null }, data });
    });
  }

  async delete(id: number, actor: TeacherActor, deleteStudents = false) {
    if (deleteStudents) throw new BadRequestException('刪除班級不會刪除學生帳號，請另行使用學生刪除功能');
    await ensureClassManageAccess(this.prisma, actor, id);
    return withStudentTransaction(this.prisma, async (tx) => {
      await ensureClassManageAccess(tx, actor, id);
      const linkedStudents = await tx.studentClass.findMany({
        where: { classId: id, removedAt: null },
        select: { studentId: true },
      });
      const deletedClass = await tx.class.update({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
      await tx.examSession.updateMany({ where: { classId: id, status: { in: ['pending', 'in_progress', 'paused'] } }, data: { status: 'cancelled', resultFlag: 'class_deleted' } });
      await tx.studentClass.updateMany({ where: { classId: id, removedAt: null }, data: { removedAt: new Date() } });
      const deletedStudentCount = deleteStudents
        ? await this.deleteOrphanStudents(tx, linkedStudents.map((row) => row.studentId), actor.id)
        : 0;
      return {
        deletedClass,
        deletedStudentCount,
        historyRetained: true,
      };
    });
  }

  async clearStudents(id: number, actor: TeacherActor, deleteStudentRecords = false) {
    await ensureClassManageAccess(this.prisma, actor, id);
    return withStudentTransaction(this.prisma, async (tx) => {
      await ensureClassManageAccess(tx, actor, id);
      const linkedStudents = await tx.studentClass.findMany({
        where: { classId: id, removedAt: null },
        select: { studentId: true },
      });
      const removedMemberships = await tx.studentClass.updateMany({
        where: { classId: id, removedAt: null },
        data: { removedAt: new Date() },
      });
      const deletedStudentCount = deleteStudentRecords
        ? await this.deleteOrphanStudents(tx, linkedStudents.map((row) => row.studentId), actor.id)
        : 0;
      return {
        removedMemberships: removedMemberships.count,
        deletedStudentCount,
        historyRetained: true,
      };
    });
  }

  async addTeacher(classId: number, teacherId: number, actor: TeacherActor) {
    await ensureClassManageAccess(this.prisma, actor, classId);
    return this.prisma.teacherClass.upsert({
      where: { teacherId_classId: { teacherId, classId } },
      update: { role: 'member' },
      create: { classId, teacherId, role: 'member' },
    });
  }

  async assignTeacher(classId: number, teacherId: number, role: 'owner' | 'member', actor: TeacherActor) {
    await ensureClassManageAccess(this.prisma, actor, classId);
    if (actor.id === teacherId) {
      throw new BadRequestException('不可邀請自己管理班級');
    }
    return this.prisma.teacherClass.upsert({
      where: { teacherId_classId: { teacherId, classId } },
      update: { role },
      create: { classId, teacherId, role },
    });
  }

  async removeTeacher(classId: number, teacherId: number, actor: TeacherActor) {
    await ensureClassManageAccess(this.prisma, actor, classId);
    return this.prisma.teacherClass.delete({
      where: { teacherId_classId: { teacherId, classId } },
    });
  }

  async getClassStats(classId: number, actor: TeacherActor) {
    await ensureClassAccess(this.prisma, actor, classId);
    const aggregate = await this.prisma.answer.aggregate({
      where: {
        session: await teacherSessionWhere(this.prisma, actor, [classId]),
        aiScore: { not: null },
      },
      _avg: { aiScore: true },
      _max: { aiScore: true },
      _count: { aiScore: true },
    });

    return {
      average: Math.round(Number(aggregate._avg.aiScore || 0) * 100) / 100,
      max: Number(aggregate._max.aiScore || 0),
      totalAnswered: aggregate._count.aiScore,
    };
  }
}
