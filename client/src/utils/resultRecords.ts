export const RUBRIC_COLUMNS = [
  ['taskCompletion', 'Task Completion (TC)', ['taskAchievement', 'TC', 'task_completion']],
  ['coherenceCohesion', 'Coherence and Cohesion (CC)', ['organization', 'CC', 'coherence_cohesion']],
  ['lexicalResource', 'Lexical Resource (LR)', ['vocabulary', 'LR', 'lexical_resource']],
  ['grammaticalRangeAccuracy', 'Grammatical Range and Accuracy (GRA)', ['languageUse', 'GRA', 'grammatical_range_accuracy']],
] as const;

export function rubricValues(raw: unknown): Array<number | null> {
  const record = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return RUBRIC_COLUMNS.map(([key, , aliases]) => {
    for (const name of [key, ...aliases]) {
      const value = record[name];
      if (value === null || value === undefined || value === '') continue;
      const number = Number(value);
      if (Number.isFinite(number) && number >= 0 && number <= 5) return number;
    }
    return null;
  });
}

export function resultDate(record: { submittedAt?: string | null; startedAt?: string | null; exam?: { startTime?: string } }): string {
  const raw = record.submittedAt || record.startedAt || record.exam?.startTime;
  if (!raw || !Number.isFinite(Date.parse(raw))) return '';
  return new Date(Date.parse(raw) + 8 * 3600000).toISOString().slice(0, 10);
}

export function selectResultSessions<T extends { id: number; examId?: number; exam?: { id?: number } }>(sessions: T[], examId: string | null, sessionId: string | null): T[] {
  return sessions.filter(session => (!examId || Number(session.examId ?? session.exam?.id) === Number(examId))
    && (!sessionId || session.id === Number(sessionId)));
}
