export type WritingHintLevel = 1 | 2 | 3;

type HintGuidance = {
  label: string;
  description: string;
  teacherPlaceholder: string;
};

const GUIDANCE: Record<WritingHintLevel, Record<'zh-TW' | 'en', HintGuidance>> = {
  1: {
    'zh-TW': {
      label: '提示 1｜理解題目',
      description: '確認寫作任務、對象、目的、文體與限制條件。',
      teacherPlaceholder: '例：指出任務、對象、目的、文體、字數與必須完成的要求。',
    },
    en: {
      label: 'Hint 1 | Understand the task',
      description: 'Identify the task, audience, purpose, genre, and constraints.',
      teacherPlaceholder: 'Example: identify the task, audience, purpose, genre, word count, and required elements.',
    },
  },
  2: {
    'zh-TW': {
      label: '提示 2｜整理內容',
      description: '整理可用關鍵字、句型、理由與例子。',
      teacherPlaceholder: '例：提供關鍵字、可用句型、2 個理由與 1 個例子方向。',
    },
    en: {
      label: 'Hint 2 | Organize ideas',
      description: 'Collect useful keywords, sentence patterns, reasons, and examples.',
      teacherPlaceholder: 'Example: provide keywords, sentence patterns, two reasons, and one example direction.',
    },
  },
  3: {
    'zh-TW': {
      label: '提示 3｜組織寫作',
      description: '規劃主題句、支持句、順序與結尾；不提供完整答案。',
      teacherPlaceholder: '例：主題句 → 理由與例子 → 結尾句，並附完成前檢查清單；不得提供完整文章。',
    },
    en: {
      label: 'Hint 3 | Structure the writing',
      description: 'Plan the topic sentence, support, order, and conclusion without giving a full answer.',
      teacherPlaceholder:
        'Example: topic sentence → reasons and examples → conclusion, plus a final checklist; do not provide a full response.',
    },
  },
};

export function normalizeWritingHintLevel(level: number): WritingHintLevel {
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 1;
}

export function getWritingHintGuidance(level: number, locale: 'zh-TW' | 'en' = 'zh-TW'): HintGuidance {
  if (Number.isSafeInteger(level) && level > 3) {
    return locale === 'en'
      ? { label: `Hint ${level}`, description: 'Additional writing guidance.', teacherPlaceholder: 'Enter guidance for this step without providing a full answer.' }
      : { label: `提示 ${level}`, description: '補充寫作引導。', teacherPlaceholder: '請輸入此步驟的提示，避免提供完整答案。' };
  }
  return GUIDANCE[normalizeWritingHintLevel(level)][locale];
}
