import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value, 'Invalid date');
export const classResultsQuery = z.object({
  page: z.coerce.number().int().min(0).max(100000).default(0),
  from: date.optional(), to: date.optional(), examId: z.string().uuid().optional(), userId: z.string().uuid().optional(), runId: z.string().uuid().optional(),
  mode: z.enum(['EXAM', 'PRACTICE']).optional(),
  view: z.literal('runs').optional(),
  history: z.enum(['current','all']).optional(),
}).strict();
export type ClassResultsQuery = z.infer<typeof classResultsQuery>;

export function classResultsWhere(scope: Prisma.AttemptWhereInput, query: ClassResultsQuery): Prisma.AttemptWhereInput {
  if (query.from && query.to && query.from > query.to) throw new BadRequestException('From date must not follow to date');
  return { AND: [scope, {
    ...(query.examId ? { task: { examId: query.examId } } : {}), ...(query.userId ? { userId: query.userId } : {}), ...(query.mode ? { mode: query.mode } : {}),
    ...(query.runId ? { OR: [{ sessionId: query.runId }, { id: query.runId, sessionId: null }] } : {}),
    ...(query.from || query.to ? { startedAt: { ...(query.from ? { gte: new Date(`${query.from}T00:00:00+08:00`) } : {}), ...(query.to ? { lt: new Date(new Date(`${query.to}T00:00:00+08:00`).getTime() + 86400000) } : {}) } } : {}),
  }] };
}
