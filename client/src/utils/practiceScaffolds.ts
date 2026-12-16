/** The four criteria of a practice set, in the order teachers write their scaffolds. */
export const SCAFFOLD_CRITERIA = ['fluency', 'accuracy', 'complexity', 'task'] as const;
export type ScaffoldCriterion = (typeof SCAFFOLD_CRITERIA)[number];
export type Scaffolds = Partial<Record<ScaffoldCriterion, string>>;

const LABELS: Record<ScaffoldCriterion, { zh: string; en: string; zhHelp: string; enHelp: string }> = {
  fluency: { zh: '流暢度', en: 'Fluency', zhHelp: '例：用 first、because、so 把想法連起來，一句接一句寫下去。', enHelp: 'Example: link ideas with first, because and so, and keep writing.' },
  accuracy: { zh: '正確性', en: 'Accuracy', zhHelp: '例：檢查主詞動詞一致和過去式。', enHelp: 'Example: check subject-verb agreement and past tense.' },
  complexity: { zh: '複雜度', en: 'Complexity', zhHelp: '例：試著用 although 或 which 寫一個較長的句子。', enHelp: 'Example: try one longer sentence with although or which.' },
  task: { zh: '任務完成', en: 'Task completion', zhHelp: '例：寫出時間、地點和一個理由。', enHelp: 'Example: include when, where and one reason.' },
};

export function scaffoldLabel(key: ScaffoldCriterion, en: boolean) {
  return en ? LABELS[key].en : LABELS[key].zh;
}
export function scaffoldExample(key: ScaffoldCriterion, en: boolean) {
  return en ? LABELS[key].enHelp : LABELS[key].zhHelp;
}

export function readScaffolds(value: unknown): Scaffolds {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(SCAFFOLD_CRITERIA.flatMap((key) => {
    const text = (value as Record<string, unknown>)[key];
    return typeof text === 'string' && text.trim() ? [[key, text]] : [];
  }));
}

/** Editor slots in criterion order, from stored scaffolds. */
export function scaffoldSlots(scaffolds: Scaffolds | undefined): string[] {
  return SCAFFOLD_CRITERIA.map((key) => scaffolds?.[key] ?? '');
}

export function slotsToScaffolds(slots: string[]): Scaffolds {
  return Object.fromEntries(SCAFFOLD_CRITERIA.flatMap((key, index) => {
    const text = slots[index]?.trim();
    return text ? [[key, text]] : [];
  }));
}
