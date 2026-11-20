import type { Prisma, PrismaClient } from '@prisma/client';

type Definition = { exam: Record<string, unknown>; questions: Array<Record<string, unknown>> };
type Database = Pick<PrismaClient, 'examSessionDefinition'>;

export function createRunDefinition(exam: Record<string, unknown> & { questions: unknown[] }): Prisma.InputJsonValue {
  const { questions, ...metadata } = exam;
  return JSON.parse(JSON.stringify({ exam: metadata, questions })) as Prisma.InputJsonValue;
}

// Preserve each caller's select projection, especially the student's omission of answers.
function project<T>(current: T, saved: Record<string, unknown>): T {
  if (!current || typeof current !== 'object') return current;
  const result = { ...current } as Record<string, unknown>;
  for (const key of Object.keys(result)) {
    if (!(key in saved)) continue;
    result[key] = result[key] instanceof Date ? new Date(String(saved[key])) : saved[key];
  }
  return result as T;
}

export async function runDefinition(db: Database, sessionId: number): Promise<Definition | null> {
  const row = await db.examSessionDefinition.findUnique({ where: { sessionId } });
  if (!row) return null; // Existing runs retain their historical behavior; never fabricate a past snapshot.
  return row.content as unknown as Definition;
}

export async function applyRunDefinition<T extends { id: number; exam?: unknown; answers?: unknown[] }>(db: Database, session: T | null): Promise<T | null> {
  if (!session) return session;
  const saved = await runDefinition(db, session.id);
  if (!saved) return session;
  if (session.exam && typeof session.exam === 'object') {
    const exam = project(session.exam, saved.exam) as Record<string, unknown>;
    if (Array.isArray(exam.questions)) exam.questions = saved.questions.map(question => project((exam.questions as object[])[0] ?? question, question));
    Object.assign(session.exam, exam);
  }
  if (session.answers) for (const item of session.answers) {
    const answer = item as { questionId: number; question?: unknown };
    const question = saved.questions.find(row => row.id === answer.questionId);
    if (question && answer.question) answer.question = project(answer.question, question);
  }
  return session;
}

export async function runQuestions<T extends { id: number }>(db: Database, sessionId: number, fallback: T[]): Promise<T[]> {
  const saved = await runDefinition(db, sessionId);
  return saved ? saved.questions.map(question => project(fallback.find(row => row.id === question.id) ?? fallback[0] ?? question, question) as T) : fallback;
}

export async function applyAnswerDefinitions<T extends { sessionId?: number; questionId: number; question: unknown }>(db: Database, answers: T[]): Promise<void> {
  const definitions = new Map<number, Definition | null>();
  for (const id of new Set(answers.map(answer => answer.sessionId).filter((id): id is number => Number.isInteger(id)))) definitions.set(id, await runDefinition(db, id));
  for (const answer of answers) {
    const question = definitions.get(answer.sessionId ?? -1)?.questions.find(row => row.id === answer.questionId);
    if (question) answer.question = project(answer.question, question);
  }
}
