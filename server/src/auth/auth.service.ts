import { Injectable, NotFoundException, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { TeacherActor } from './access';
import type { IdentityUser } from '../identity/identity-account';

/**
 * Sign-in, password changes and resets moved to the account center (speaking/apps/accounts).
 * Writing only reads the identity it was given and keeps learner preferences.
 */
@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService) {}

  /** Same profile shape the old POST /auth/sign-in returned, so the client can fill its localStorage keys. */
  async session(user: IdentityUser) {
    if (user.role === 'student') {
      const student = await this.prisma.student.findUnique({
        where: { id: user.id, deletedAt: null },
        select: {
          id: true, studentId: true, name: true, schoolName: true,
          classes: {
            where: { removedAt: null, class: { deletedAt: null } },
            select: { class: { select: { id: true, name: true } } },
            orderBy: { classId: 'asc' },
          },
        },
      });
      if (!student) throw new UnauthorizedException('登入已失效，請重新登入');
      const classNames = student.classes.map(row => row.class.name);
      return {
        role: 'student' as const,
        readOnly: user.readOnly,
        student: {
          id: student.id, studentId: student.studentId, name: student.name, schoolName: student.schoolName,
          classIds: student.classes.map(row => row.class.id), classNames, className: classNames.join('、'),
        },
      };
    }
    const teacher = await this.prisma.teacher.findUnique({ where: { id: user.id }, select: { id: true, email: true, name: true, role: true } });
    if (!teacher) throw new UnauthorizedException('登入已失效，請重新登入');
    return { role: teacher.role, readOnly: user.readOnly, teacher: { id: teacher.id, email: teacher.email, name: teacher.name, role: teacher.role } };
  }

  async studentFeedbackPreference(studentId: number, feedbackLanguage?: string) {
    const student = await this.prisma.student.findUnique({ where: { id: studentId, deletedAt: null }, select: { id: true, feedbackLanguage: true } });
    if (!student) throw new NotFoundException('學生不存在');
    if (feedbackLanguage === undefined) return { feedbackLanguage: student.feedbackLanguage };
    if (!['en-zh', 'en-vi', 'zh-TW', 'en', 'vi'].includes(feedbackLanguage)) throw new BadRequestException('不支援的回饋語言');
    return this.prisma.student.update({ where: { id: studentId, deletedAt: null }, data: { feedbackLanguage }, select: { feedbackLanguage: true } });
  }

  async listStudentPasswordResets(actor: TeacherActor) {
    return this.prisma.studentPasswordResetRequest.findMany({
      where: { status: 'pending', student: { deletedAt: null, ...(actor.role === 'admin' ? {} : {
        classes: { some: { removedAt: null, class: { deletedAt: null, teachers: { some: { teacherId: actor.id } } } } },
      }) } },
      select: { id: true, requestedAt: true, student: { select: {
        id: true, studentId: true, name: true, classes: {
          where: { removedAt: null, class: { deletedAt: null, ...(actor.role === 'admin' ? {} : { teachers: { some: { teacherId: actor.id } } }) } },
          select: { class: { select: { id: true, name: true } } },
        },
      } } },
      orderBy: { requestedAt: 'asc' },
      take: 500,
    });
  }
}
