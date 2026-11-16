import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Results use the submission date in Taiwan, falling back to the start date. */
export function resultDateWhere(date?: string): Prisma.ExamSessionWhereInput {
  if (!date) return {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new BadRequestException('日期格式須為 YYYY-MM-DD');
  }
  const start = new Date(`${date}T00:00:00+08:00`);
  if (!Number.isFinite(start.getTime()) || new Date(start.getTime() + 8 * 3600000).toISOString().slice(0, 10) !== date) {
    throw new BadRequestException('日期無效');
  }
  const range = { gte: start, lt: new Date(start.getTime() + 86400000) };
  return { OR: [
    { submittedAt: range },
    { submittedAt: null, startedAt: range },
    { submittedAt: null, startedAt: null, exam: { startTime: range } },
  ] };
}
