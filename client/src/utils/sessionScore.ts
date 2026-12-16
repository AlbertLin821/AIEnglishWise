type ScoreAnswer = {
  aiScore?: unknown;
  aiModel?: string | null;
  question?: { maxPoints?: unknown };
};

function questionMaxPoints(maxPoints: unknown): number {
  return Math.max(1, Number(maxPoints) || 100);
}

function rawAiScore(aiScore: unknown): number {
  const raw = Number(aiScore);
  return Number.isFinite(raw) ? raw : 0;
}

/**
 * 依各題配分（maxPoints）將 0–100 的 aiScore 換算為整份試卷加權得分率（0–100）。
 */
export function sessionScorePercent(
  answers: ScoreAnswer[] | undefined | null,
): number {
  if (!answers?.length) return 0;
  const max = sessionMaxPoints(answers);
  if (max <= 0) return 0;
  return Math.round((sessionEarnedPoints(answers) / max) * 100);
}

export function sessionMaxPoints(
  answers: ScoreAnswer[] | undefined | null,
): number {
  if (!answers?.length) return 0;
  return answers.reduce(
    (sum, a) => sum + questionMaxPoints(a.question?.maxPoints),
    0,
  );
}

/** 各題換算後得分加總（與畫面「得分」欄可直接對加）。 */
export function sessionEarnedPoints(
  answers: ScoreAnswer[] | undefined | null,
): number {
  if (!answers?.length) return 0;
  let total = 0;
  for (const a of answers) {
    total += earnedPointsOnQuestion(a.aiScore, a.question?.maxPoints);
  }
  return Math.round(total * 100) / 100;
}

/** 顯示用：例如「85 / 200」（依各題配分加總）。 */
export function formatSessionTotalScore(
  answers: ScoreAnswer[] | undefined | null,
): string {
  if (!hasCompleteScores(answers)) return '—';
  return `${sessionEarnedPoints(answers)} / ${sessionMaxPoints(answers)}`;
}

export function hasCompleteScores(
  answers: { aiScore?: unknown; aiModel?: string | null }[] | undefined | null,
): boolean {
  return Boolean(
    answers?.length &&
      answers.every((a) => a.aiScore !== null && a.aiScore !== undefined && !['pending_review', 'ai_queued', 'ai_grading', 'efl-v2:review', 'efl-v2:retest'].includes(a.aiModel ?? '')),
  );
}

export function earnedPointsOnQuestion(
  aiScore: unknown,
  maxPoints: unknown,
): number {
  const mp = questionMaxPoints(maxPoints);
  return Math.round((rawAiScore(aiScore) / 100) * mp * 100) / 100;
}

/** 該題配分佔整卷比重（0–100）。 */
export function questionWeightPercent(
  maxPoints: unknown,
  totalMaxPoints: number,
): number {
  if (totalMaxPoints <= 0) return 0;
  return Math.round((questionMaxPoints(maxPoints) / totalMaxPoints) * 1000) / 10;
}
