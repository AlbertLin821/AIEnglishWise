import { questionHtmlToPlainText } from './questionRichText';

export type WritingQuestionType =
  | 'essay'
  | 'general_paragraph_writing'
  | 'essay_writing'
  | 'paragraph_writing'
  | 'email_writing'
  | 'academic_discussion' | 'chinese_writing';

const WRITING_TYPES = new Set<string>([
  'essay',
  'general_paragraph_writing',
  'essay_writing',
  'paragraph_writing',
  'email_writing',
  'academic_discussion',
  'chinese_writing',
]);

export function isWritingQuestionType(type: string | undefined): type is WritingQuestionType {
  return Boolean(type && WRITING_TYPES.has(type));
}

export const WRITING_TYPE_LABELS: Record<WritingQuestionType, { zh: string; en: string }> = {
  chinese_writing: { zh: '中文寫作', en: 'Chinese Writing' },
  essay: { zh: '照片句子寫作題', en: 'Picture Sentence Writing' },
  general_paragraph_writing: { zh: '段落寫作', en: 'Paragraph Writing' },
  essay_writing: { zh: '英文作文', en: 'Essay Writing' },
  paragraph_writing: { zh: '圖表描述題', en: 'Chart Description' },
  email_writing: { zh: 'Email撰寫', en: 'Email Writing' },
  academic_discussion: { zh: '學術討論題目', en: 'Academic Discussion' },
};

export function writingTypeLabel(type: WritingQuestionType, locale: 'zh' | 'en'): string {
  return WRITING_TYPE_LABELS[type][locale];
}

export function writingTypeLabelBilingual(type: WritingQuestionType): string {
  const { en, zh } = WRITING_TYPE_LABELS[type];
  return `${en} ${zh}`;
}

export function defaultSuggestedWordCount(type: WritingQuestionType): string | null {
  switch (type) {
    case 'essay':
      return '12–20';
    case 'general_paragraph_writing':
      return '500';
    case 'essay_writing':
      return '500';
    case 'paragraph_writing':
      return '50–70';
    case 'email_writing':
      return '80–120';
    case 'academic_discussion':
      return '100+';
    default:
      return null;
  }
}

export function extractSuggestedWordCount(
  content?: string | null,
  contentHtml?: string | null,
): string | null {
  const text = (contentHtml ? questionHtmlToPlainText(contentHtml) : content) || '';
  const rangeMatch = text.match(
    /(?:字數建議|建議字數|Suggested(?:\s+word\s+count)?)[：:\s]*(\d+)\s*[–\-~～]\s*(\d+)/i,
  );
  const explicit = text.match(/\b(\d{1,4})\s*[–\-~～]\s*(\d{1,4})\s+words\b/i);
  if (explicit) return explicit[1] + '–' + explicit[2];
  if (rangeMatch) return `${rangeMatch[1]}–${rangeMatch[2]}`;

  const singleMatch = text.match(/(?:字數建議|建議字數|about|approximately)\s*[：:\s]*(\d+)/i);
  if (singleMatch) return singleMatch[1];

  return null;
}

export function getSuggestedWordCount(
  type: WritingQuestionType,
  content?: string | null,
  contentHtml?: string | null,
): string | null {
  return extractSuggestedWordCount(content, contentHtml) ?? defaultSuggestedWordCount(type);
}

/**
 * Teachers sometimes store both target words in word1 as "a; b" or "a / b".
 * Normalize to a display pair so student UI and preview stay complete.
 */
export function resolveTargetWordPair(
  word1?: string | null,
  word2?: string | null,
): { word1?: string; word2?: string } {
  const raw1 = String(word1 ?? '').trim();
  const raw2 = String(word2 ?? '').trim();
  if (raw1 && raw2) return { word1: raw1, word2: raw2 };
  if (!raw1 && !raw2) return {};
  if (raw1 && !raw2) {
    const parts = raw1
      .split(/\s*[;；|/／]\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return { word1: parts[0], word2: parts.slice(1).join(' ') };
    }
    return { word1: raw1 };
  }
  return { word1: raw1 || undefined, word2: raw2 || undefined };
}

export function writingPlaceholderI18nKey(type: WritingQuestionType): string {
  switch (type) {
    case 'essay':
      return 'exam.sentencePlaceholder';
    case 'general_paragraph_writing':
      return 'exam.paragraphPlaceholder';
    case 'essay_writing':
      return 'exam.essayWritingPlaceholder';
    case 'paragraph_writing':
      return 'exam.chartPlaceholder';
    case 'email_writing':
      return 'exam.emailPlaceholder';
    case 'academic_discussion':
      return 'exam.academicDiscussionPlaceholder';
    default:
      return 'exam.writingPlaceholder';
  }
}

/** Essay exams use 5 questions per group (6 groups = 30 questions). */
export function getEssayGroupInfo(orderNum: number, groupSize = 5) {
  const safeOrder = Math.max(1, orderNum);
  const groupNumber = Math.ceil(safeOrder / groupSize);
  const questionInGroup = ((safeOrder - 1) % groupSize) + 1;
  return { groupNumber, questionInGroup, groupSize };
}
