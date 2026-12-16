export const axes = ['A', 'B', 'C', 'D'] as const;
export type Axis = typeof axes[number];
export type Scores = Record<Axis, number>;
export type LevelBand = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

const names = {
  A: ['內容發展', 'Content development'],
  B: ['語言複雜度', 'Language complexity'],
  C: ['語言準確度', 'Language accuracy'],
  D: ['語用適切性', 'Pragmatic appropriateness'],
};

export function axisName(axis: Axis, en: boolean) {
  return axis + ' ' + names[axis][en ? 1 : 0];
}

export function totalScores(scores: Scores) {
  return axes.reduce((sum, axis) => sum + scores[axis], 0);
}

export const isEflGrade = (model: unknown) => typeof model === 'string' && model.startsWith('efl-v2:');

export function eflHold(model: unknown, en: boolean) {
  if (model === 'efl-v2:retest') return en ? 'Retest needed' : '需要補測';
  if (model === 'efl-v2:review') return en ? 'Awaiting teacher review' : '等待教師複核';
  return '';
}

export function readEflScores(raw: unknown): Scores | undefined {
  if (!raw || typeof raw !== 'object') return;
  const scores = raw as Scores;
  return axes.every(k => Number.isInteger(scores[k]) && scores[k] >= 0 && scores[k] <= 5) ? scores : undefined;
}

export type EflStep = {
  status?: 'new' | 'ready' | 'retest' | 'review' | 'independent' | 'completed';
  focus?: Axis;
  level?: number;
  student?: { quote: string; hint_zh: string; hint_en: string; cue_en: string };
  scores?: Scores;
  reason?: string;
};

export type EflRecord = EflStep & {
  answer: string;
  primary?: Axis[];
  secondary?: Axis[];
  after_retry?: { check_zh: string; check_en: string };
  evidence?: Partial<Record<Axis, { quote: string; why_zh: string }>>;
  source: string;
  createdAt: string;
};

export type EflActivity = EflStep & {
  efl?: boolean;
  round?: number;
  total?: number;
  selfCheck?: { check_zh: string; check_en: string };
  history?: EflRecord[];
};

export type EflPlan = {
  policy?: 'efl-v2';
  levelBand?: LevelBand;
  baseline?: Scores;
};
