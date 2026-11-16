export function questionDeadline(startedAt: Date | null, questions: Array<{ id: number; timeLimit: number | null }>, questionId: number): number | null {
  if (!startedAt || questions.some((question) => !question.timeLimit)) return null;
  let minutes = 0;
  for (const question of questions) {
    minutes += question.timeLimit ?? 0;
    if (question.id === questionId) return startedAt.getTime() + minutes * 60_000;
  }
  return null;
}

export function questionStartsAt(startedAt: Date | null, questions: Array<{ id: number; timeLimit: number | null }>, questionId: number): number | null {
  if (!startedAt || questions.some((question) => !question.timeLimit)) return null;
  let minutes = 0;
  for (const question of questions) {
    if (question.id === questionId) return startedAt.getTime() + minutes * 60_000;
    minutes += question.timeLimit ?? 0;
  }
  return null;
}
