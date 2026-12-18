import type { Prisma } from '@prisma/client';

export function assignedClass(teacherId: string): Pick<Prisma.SpeakingClassWhereInput, 'OR'> {
  return { OR: [{ teacherId }, { assistants: { some: { teacherId } } }] };
}
