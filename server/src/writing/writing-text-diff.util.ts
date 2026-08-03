/** Lightweight English word / sentence diff helpers for research metrics. */

export type WordDiffStats = {
  changedWordsCount: number;
  addedWordsCount: number;
  deletedWordsCount: number;
  draftWordCount: number;
  revisedWordCount: number;
  wordCountChange: number;
  sentenceCountChange: number;
  revisionDistance: number;
};

function tokenizeWords(input: string): string[] {
  return String(input || '')
    .trim()
    .match(/[A-Za-z]+(?:[-'][A-Za-z]+)*/g) ?? [];
}

function countSentences(input: string): number {
  const text = String(input || '').trim();
  if (!text) return 0;
  const parts = text.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 0 ? parts.length : 1;
}

/**
 * Approximate edit distance on word tokens (Levenshtein).
 * Caps at 2_000 tokens to keep scoring paths cheap.
 */
export function computeWordDiffStats(before: string, after: string): WordDiffStats {
  const a = tokenizeWords(before).slice(0, 2_000);
  const b = tokenizeWords(after).slice(0, 2_000);
  const draftWordCount = a.length;
  const revisedWordCount = b.length;
  const wordCountChange = revisedWordCount - draftWordCount;
  const sentenceCountChange = countSentences(after) - countSentences(before);

  if (a.length === 0 && b.length === 0) {
    return {
      changedWordsCount: 0,
      addedWordsCount: 0,
      deletedWordsCount: 0,
      draftWordCount: 0,
      revisedWordCount: 0,
      wordCountChange: 0,
      sentenceCountChange: 0,
      revisionDistance: 0,
    };
  }

  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = new Array<number>(cols);
  for (let j = 0; j < cols; j += 1) dp[j] = j;

  for (let i = 1; i < rows; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j < cols; j += 1) {
      const temp = dp[j];
      if (a[i - 1].toLowerCase() === b[j - 1].toLowerCase()) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev + 1, dp[j] + 1, dp[j - 1] + 1);
      }
      prev = temp;
    }
  }

  const revisionDistance = dp[b.length];
  const addedWordsCount = Math.max(0, revisedWordCount - draftWordCount);
  const deletedWordsCount = Math.max(0, draftWordCount - revisedWordCount);
  const changedWordsCount = Math.max(
    revisionDistance,
    addedWordsCount + deletedWordsCount,
  );

  return {
    changedWordsCount,
    addedWordsCount,
    deletedWordsCount,
    draftWordCount,
    revisedWordCount,
    wordCountChange,
    sentenceCountChange,
    revisionDistance,
  };
}

export const AI_FEEDBACK_TYPE_KEYS = [
  'grammar',
  'vocabulary',
  'organization',
  'task_completion',
  'tone',
] as const;

export type AiFeedbackType = (typeof AI_FEEDBACK_TYPE_KEYS)[number];

const FEEDBACK_TYPE_PATTERNS: Array<{ type: AiFeedbackType; pattern: RegExp }> = [
  {
    type: 'grammar',
    pattern:
      /\b(grammar|grammatical|tense|article|preposition|subject-verb|agreement|fragment|run-on|punctuation)\b|文法|時態|冠詞|介系詞|主詞動詞|句構/i,
  },
  {
    type: 'vocabulary',
    pattern: /\b(vocabulary|word choice|collocation|word form|diction)\b|字彙|用字|詞彙|搭配詞/i,
  },
  {
    type: 'organization',
    pattern:
      /\b(organization|organisation|coherence|cohesion|transition|topic sentence|thesis|paragraph structure|hook|concluding)\b|組織|連貫|銜接|主題句|結構|結論句/i,
  },
  {
    type: 'task_completion',
    pattern:
      /\b(task completion|task achievement|off-topic|prompt|requirements?|address the question)\b|題目要求|切題|任務完成|未回應題目/i,
  },
  {
    type: 'tone',
    pattern:
      /\b(tone|register|polite|greeting|closing|email format|salutation)\b|語氣|禮貌|問候|結尾|信件格式/i,
  },
];

export function classifyAiFeedbackTypes(feedback: string | null | undefined): AiFeedbackType[] {
  const text = String(feedback ?? '');
  if (!text.trim()) return [];
  const found = new Set<AiFeedbackType>();
  for (const entry of FEEDBACK_TYPE_PATTERNS) {
    if (entry.pattern.test(text)) found.add(entry.type);
  }
  return AI_FEEDBACK_TYPE_KEYS.filter((key) => found.has(key));
}

export type RubricSubscores = {
  taskCompletion: number | null;
  coherenceCohesion: number | null;
  lexicalResource: number | null;
  grammaticalRangeAccuracy: number | null;
  /** @deprecated legacy alias */
  taskAchievement?: number | null;
  /** @deprecated legacy alias */
  organization?: number | null;
  /** @deprecated legacy alias */
  languageUse?: number | null;
  /** @deprecated legacy alias */
  vocabulary?: number | null;
};

export function normalizeRubricSubscores(raw: unknown): RubricSubscores | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const pick = (keys: string[]): number | null => {
    for (const key of keys) {
      if (row[key] === null || row[key] === undefined || row[key] === '') continue;
      const num = Number(row[key]);
      if (Number.isFinite(num)) return Math.min(5, Math.max(0, Math.round(num * 100) / 100));
    }
    return null;
  };
  const result: RubricSubscores = {
    taskCompletion: pick([
      'taskCompletion',
      'task_completion',
      'Task Completion',
      'TC',
      'taskAchievement',
      'task_achievement',
      'Task Achievement',
    ]),
    coherenceCohesion: pick([
      'coherenceCohesion',
      'coherence_cohesion',
      'Coherence and Cohesion',
      'CC',
      'organization',
      'Organization',
    ]),
    lexicalResource: pick([
      'lexicalResource',
      'lexical_resource',
      'Lexical Resource',
      'LR',
      'vocabulary',
      'Vocabulary',
    ]),
    grammaticalRangeAccuracy: pick([
      'grammaticalRangeAccuracy',
      'grammatical_range_accuracy',
      'Grammatical Range and Accuracy',
      'GRA',
      'languageUse',
      'language_use',
      'Language Use',
    ]),
  };
  if (
    result.taskCompletion == null &&
    result.coherenceCohesion == null &&
    result.lexicalResource == null &&
    result.grammaticalRangeAccuracy == null
  ) {
    return null;
  }
  // Keep legacy aliases populated for older UI / CSV consumers.
  result.taskAchievement = result.taskCompletion;
  result.organization = result.coherenceCohesion;
  result.languageUse = result.grammaticalRangeAccuracy;
  result.vocabulary = result.lexicalResource;
  return result;
}
