export const LEGACY_CRITERIA = ['task', 'complexity', 'accuracy', 'pragmatics'] as const;
export const SCAFFOLD_CRITERIA = ['task', 'organization', 'complexity', 'accuracy', 'pragmatics'] as const;
export const DIMENSION_KEYS = {
  task: 'content_task_completion', organization: 'organization_coherence', complexity: 'complexity',
  accuracy: 'accuracy', pragmatics: 'pragmatic_appropriateness',
} as const;
export type ScaffoldCriterion = (typeof SCAFFOLD_CRITERIA)[number];
export type Scaffolds = Partial<Record<ScaffoldCriterion, string>>;

const LABELS: Record<ScaffoldCriterion, { zh: string; en: string; zhHelp: string; enHelp: string }> = {
  task: { zh: '內容發展與任務達成', en: 'Content Development / Task Completion', zhHelp: '例：提供構思方向、可以寫的想法或背景知識。', enHelp: 'Example: ideas, angles or background knowledge to plan with.' },
  organization: { zh: '組織與連貫性', en: 'Organization & Coherence', zhHelp: '例：用轉折詞連結主題句與例子。', enHelp: 'Example: connect the topic sentence to its example with a transition.' },
  complexity: { zh: '語言複雜度', en: 'Language complexity', zhHelp: '例：提供進階詞彙和一個可以套用的句型。', enHelp: 'Example: advanced words and one sentence pattern to try.' },
  accuracy: { zh: '語言準確度', en: 'Language accuracy', zhHelp: '例：提醒要檢查的文法和用字，引導學生自己修正。', enHelp: 'Example: grammar and word choices to check and correct.' },
  pragmatics: { zh: '語用適切性', en: 'Pragmatic appropriateness', zhHelp: '例：提醒語氣、禮貌、寫給誰和情境資訊。', enHelp: 'Example: tone, politeness, audience and situation.' },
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
    const hints = value as Record<string, unknown>;
    const text = hints[key] ?? hints[DIMENSION_KEYS[key]];
    return typeof text === 'string' && text.trim() ? [[key, text]] : [];
  }));
}

/** Editor slots in criterion order, from stored scaffolds. */
export function scaffoldSlots(scaffolds: Scaffolds | undefined): string[] {
  return SCAFFOLD_CRITERIA.map((key) => scaffolds?.[key] ?? '');
}

export function slotsToScaffolds(slots: string[]): Scaffolds {
  const keys = slots.length <= 4 ? LEGACY_CRITERIA : SCAFFOLD_CRITERIA;
  return Object.fromEntries(keys.flatMap((key, index) => {
    const text = slots[index]?.trim();
    return text ? [[key, text]] : [];
  }));
}
