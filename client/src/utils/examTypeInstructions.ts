import type { StudentLocale } from '../i18n/studentMessages';
import { getStudentString } from '../i18n/studentMessages';
import { hasEmailAnswerContent, looksLikeEmailAnswer } from './emailAnswerFormat';

export type QuestionTypeKey =
  | 'multiple_choice'
  | 'multiple_selection'
  | 'essay'
  | 'general_paragraph_writing'
  | 'essay_writing'
  | 'paragraph_writing'
  | 'email_writing'
  | 'academic_discussion' | 'chinese_writing';

export type TypeInstructionEntry = { zh?: string; en?: string };
export type TypeInstructionsMap = Partial<Record<QuestionTypeKey, TypeInstructionEntry>>;

export const QUESTION_TYPE_ORDER: QuestionTypeKey[] = [
  'multiple_choice',
  'multiple_selection',
  'essay',
  'general_paragraph_writing',
  'essay_writing',
  'paragraph_writing',
  'email_writing',
  'academic_discussion',
  'chinese_writing',
];

export function typeInstructionI18nKey(type: QuestionTypeKey): string {
  return `typeInstructions.${type}`;
}

export function getDefaultTypeInstruction(
  type: QuestionTypeKey,
  locale: StudentLocale,
): string {
  return getStudentString(locale, typeInstructionI18nKey(type));
}

export function resolveTypeInstructionText(
  type: QuestionTypeKey,
  locale: StudentLocale,
  custom?: TypeInstructionsMap | null,
): string {
  const entry = custom?.[type];
  const localized = locale === 'en' ? entry?.en : entry?.zh;
  const fallback = entry?.zh || entry?.en;
  const trimmed = String(localized || fallback || '').trim();
  return trimmed || getDefaultTypeInstruction(type, locale);
}

export function orderedQuestionTypes(types: string[]): QuestionTypeKey[] {
  const set = new Set(types);
  return QUESTION_TYPE_ORDER.filter((t) => set.has(t));
}

export function hasAnswerContent(input: string | null | undefined): boolean {
  const raw = String(input ?? '');
  if (!raw.trim()) return false;
  if (looksLikeEmailAnswer(raw)) return hasEmailAnswerContent(raw);
  return true;
}

export function countAnsweredQuestions(
  questionIds: number[],
  answersByQuestionId: Record<number, string>,
): number {
  return questionIds.filter((id) => hasAnswerContent(answersByQuestionId[id])).length;
}

export function practiceLastQuestionStorageKey(studentId: number, examId: number): string {
  return `practice-last-q-${studentId}-${examId}`;
}
