import type { PrismaService } from '../../prisma/prisma.service';
import { parseAiSettings } from '../ai-settings';

export type CorpusSession = {
  classId: number | null;
  aiSettingsSnapshot: unknown;
  exam: { kind: string; createdBy: number; aiSettings: unknown };
};

/** Whose documents a student may search: the class teachers first, then the set's creator, without repeats. */
export async function corpusOwnerIds(prisma: Pick<PrismaService, 'teacherClass'>, session: CorpusSession): Promise<number[]> {
  const teachers = session.classId == null
    ? []
    : await prisma.teacherClass.findMany({ where: { classId: session.classId }, select: { teacherId: true } });
  return [...new Set([...teachers.map((t) => t.teacherId), session.exam.createdBy])];
}

/** True only for a practice set whose switch is on (as frozen in the attempt) and whose owners have a document. */
export async function corpusAvailable(prisma: Pick<PrismaService, 'teacherClass' | 'corpusDocument'>, session: CorpusSession): Promise<boolean> {
  if (session.exam.kind !== 'practice') return false;
  if (!parseAiSettings(session.aiSettingsSnapshot ?? session.exam.aiSettings).corpusEnabled) return false;
  const owners = await corpusOwnerIds(prisma, session);
  return (await prisma.corpusDocument.count({ where: { teacherId: { in: owners } } })) > 0;
}
