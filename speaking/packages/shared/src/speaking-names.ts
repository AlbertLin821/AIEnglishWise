import { TASK_LABELS, TASK_TYPES, type TaskType } from './task-types.js';
import { isLocale } from './locales.js';

const collections = {
  'zh-TW': ['朗讀、描述與問答', '聽力覆誦與情境訪談', '口語表達與討論'],
  en: ['Reading, description and questions', 'Listening, repetition and interviews', 'Speaking and discussion'],
  vi: ['Đọc, mô tả và trả lời câu hỏi', 'Nghe, lặp lại và phỏng vấn', 'Trình bày và thảo luận'],
} as const;

const legacyGroups = [
  /^(?:TOEIC\b(?:\s+Speaking\b)?|多益(?:口說)?)/i,
  /^(?:TOEFL\b(?:\s+iBT\b)?(?:\s+Speaking\b)?|(?:新制?)?托福(?:口說)?)/i,
  /^(?:IELTS\b(?:\s+Speaking\b)?|雅思(?:口說)?)/i,
];

// Seed titles also occur in immutable publication and attempt snapshots.
const titles = new Map<string, TaskType>([
  ['朗讀', 'READ_ALOUD'], ['朗讀句子', 'READ_ALOUD'],
  ['照片描述', 'DESCRIBE_PICTURE'], ['Describe a Picture', 'DESCRIBE_PICTURE'],
  ['依據資料回答', 'RESPOND_USING_INFORMATION'], ['Respond Using Information', 'RESPOND_USING_INFORMATION'],
  ['表達意見', 'EXPRESS_OPINION'], ['Express an Opinion', 'EXPRESS_OPINION'],
  ['聽後複誦', 'LISTEN_AND_REPEAT'], ['訪談回答', 'TAKE_INTERVIEW'], ['Take an Interview', 'TAKE_INTERVIEW'],
  ['日常訪談', 'IELTS_PART_1'], ['Part 1 · Introduction and Interview', 'IELTS_PART_1'],
  ['長篇口說', 'IELTS_PART_2'], ['Part 2 · Long Turn', 'IELTS_PART_2'],
  ['深入討論', 'IELTS_PART_3'], ['Part 3 · Discussion', 'IELTS_PART_3'],
]);
for (const labels of Object.values(TASK_LABELS)) {
  for (const type of TASK_TYPES) titles.set(labels[type], type);
}
for (const type of TASK_TYPES) titles.set(type, type);

export function speakingExamName(name: string, locale = 'zh-TW'): string {
  const labels = collections[isLocale(locale) ? locale : 'zh-TW'];
  const trimmed = name.trim();
  for (const [index, prefix] of legacyGroups.entries()) {
    const match = prefix.exec(trimmed);
    if (match) {
      const rest = trimmed.slice(match[0].length).replace(/^[\s:：·|｜/／－–—-]+/, '');
      return rest || labels[index]!;
    }
  }
  for (const names of Object.values(collections)) {
    const index = names.findIndex(value => value === trimmed);
    if (index >= 0) return labels[index]!;
  }
  return name;
}

export function speakingTaskTitle(title: string, locale = 'zh-TW'): string {
  const clean = speakingExamName(title, locale);
  const type = titles.get(clean);
  return type ? TASK_LABELS[isLocale(locale) ? locale : 'zh-TW'][type] : clean;
}
