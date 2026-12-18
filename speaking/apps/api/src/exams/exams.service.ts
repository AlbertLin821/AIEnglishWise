import { Injectable, NotFoundException } from '@nestjs/common';

import { speakingExamName, speakingTaskTitle, type Locale, type TaskType } from '@speakingwise/shared';

import { fromPrismaLocale, toPrismaLocale } from '../common/locale.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { studentTask } from './student-task.js';
import { readableBanks, type BankActor } from './bank-access.js';

export interface ExamSummary {
  id: string;
  classId: string | null;
  schoolName: string;
  folderName: string;
  type: string;
  name: string;
  subtitle: string | null;
  sections: Array<{
    id: string;
    order: number;
    title: string;
    taskCount: number;
    taskTypes: TaskType[];
    tasks: Array<{ id: string; taskType: TaskType; questionNo: string | null; title: string }>;
  }>;
}

export interface TaskDetail {
  id: string;
  examId: string;
  taskType: TaskType;
  questionNo: string | null;
  title: string;
  prompt: string;
  subtitle: string | null;
  content: unknown;
  timing: unknown;
  hints: Array<{ level: number; locale: string; text: string }>;
}

@Injectable()
export class ExamsService {
  constructor(private readonly prisma: PrismaService) {}

  async materials(locale: Locale, actor?: BankActor) {
    if (actor?.role !== 'ADMIN' && actor?.role !== 'TEACHER') return [];
    const wanted = toPrismaLocale(locale);
    const tasks = await this.prisma.task.findMany({
      where: { exam: { archivedAt: null, AND: [readableBanks(actor)] }, hints: { some: { locale: { in: [wanted, 'EN'] } } } },
      orderBy: [{ examId: 'asc' }, { order: 'asc' }],
      select: {
        id: true,
        title: true,
        taskType: true,
        exam: { select: { name: true } },
        hints: { where: { locale: { in: [wanted, 'EN'] } }, orderBy: { level: 'asc' } },
      },
    });
    return tasks.map((task) => {
      const hints = [1, 2, 3, 4].flatMap((level) => {
        const hint =
          task.hints.find((item) => item.level === level && item.locale === wanted) ??
          task.hints.find((item) => item.level === level && item.locale === 'EN');
        return hint ? [{ level, text: hint.text, locale: fromPrismaLocale(hint.locale) }] : [];
      });
      return {
        id: task.id,
        title: speakingTaskTitle(task.title, locale),
        taskType: task.taskType,
        exam: speakingExamName(task.exam.name, locale),
        hints,
      };
    });
  }

  async list(actor?: BankActor): Promise<ExamSummary[]> {
    const exams = await this.prisma.exam.findMany({
      where: { archivedAt: null, AND: [readableBanks(actor)] },
      orderBy: { type: 'asc' },
      include: {
        sections: {
          orderBy: { order: 'asc' },
          include: { tasks: { orderBy: { order: 'asc' } } },
        },
      },
    });

    return exams.map((exam) => ({
      id: exam.id,
      classId: exam.classId,
      schoolName: exam.schoolName,
      folderName: exam.folderName,
      type: exam.type,
      name: exam.name,
      subtitle: exam.subtitle,
      sections: exam.sections.map((section) => ({
        id: section.id,
        order: section.order,
        title: section.title,
        taskCount: section.tasks.length,
        taskTypes: section.tasks.map((task) => task.taskType),
        tasks: section.tasks.map((task) => ({
          id: task.id,
          taskType: task.taskType,
          questionNo: task.questionNo,
          title: task.title,
        })),
      })),
    }));
  }

  async taskDetail(taskId: string, locale: Locale, actor?: BankActor): Promise<TaskDetail> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, exam: { archivedAt: null, AND: [readableBanks(actor)] } },
      include: { hints: { orderBy: { level: 'asc' } } },
    });

    if (!task) {
      throw new NotFoundException({ message: 'Task not found' });
    }

    const wanted = toPrismaLocale(locale);
    const fallback = task.hints.filter((hint) => hint.locale === 'EN');
    const localized = task.hints.filter((hint) => hint.locale === wanted);

    return {
      id: task.id,
      examId: task.examId,
      taskType: task.taskType,
      questionNo: task.questionNo,
      title: task.title,
      prompt: studentTask(task).prompt,
      subtitle: task.subtitle,
      content: studentTask(task).content,
      timing: task.timing,
      // Students get scaffolds one task at a time from /exams/tasks/:id/scaffolds; only staff see every hint here.
      hints: (actor?.role === 'TEACHER' || actor?.role === 'ADMIN' ? (localized.length > 0 ? localized : fallback) : []).map((hint) => ({
        level: hint.level,
        locale: fromPrismaLocale(hint.locale),
        text: hint.text,
      })),
    };
  }
}
