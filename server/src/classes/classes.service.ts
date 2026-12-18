import { Injectable } from '@nestjs/common';
import { STUDENT_PRIVATE_FIELDS } from '../auth/public-student';
import { teacherSessionWhere } from '../auth/session-access';
import { PrismaService } from '../prisma/prisma.service';
import {
  ensureClassAccess,
  isAdminRole,
  type TeacherActor,
} from '../auth/access';

@Injectable()
export class ClassesService {
  constructor(private prisma: PrismaService) {}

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
