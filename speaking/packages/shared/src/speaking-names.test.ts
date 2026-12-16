import { describe, expect, it } from 'vitest';
import { LOCALES } from './locales.js';
import { speakingExamName, speakingTaskTitle } from './speaking-names.js';
import { TASK_LABELS, type TaskType } from './task-types.js';

const legacyTitles: Record<TaskType, string> = {
  READ_ALOUD: '多益口說 朗讀',
  DESCRIBE_PICTURE: '多益口說 照片描述',
  RESPOND_QUESTIONS: '多益口說 回答問題',
  RESPOND_USING_INFORMATION: '多益口說 依據資料回答',
  EXPRESS_OPINION: '多益口說 表達意見',
  LISTEN_AND_REPEAT: '新托福口說 聽後複誦',
  TAKE_INTERVIEW: '新托福口說 訪談回答',
  IELTS_PART_1: '雅思口說 日常訪談',
  IELTS_PART_2: '雅思口說 長篇口說',
  IELTS_PART_3: '雅思口說 深入討論',
};

describe.each(LOCALES)('speaking labels in %s', locale => {
  it('localizes saved questions, including legacy task types', () => {
    for (const [type, title] of Object.entries(legacyTitles)) {
      expect(speakingTaskTitle(title, locale)).toBe(TASK_LABELS[locale][type as TaskType]);
    }
  });

  it('keeps three identifiable collections when opening existing exams', () => {
    const names = ['TOEIC Speaking', 'TOEFL iBT Speaking', 'IELTS Speaking'].map(name => speakingExamName(name, locale));
    expect(new Set(names).size).toBe(3);
    expect(names.join(' ')).not.toMatch(/TOEIC|TOEFL|IELTS|多益|托福|雅思/i);
    for (const name of names) expect(speakingExamName(name, locale)).toBe(name);
  });
});

it('removes old prefixes and preserves teacher-defined content', () => {
  expect(speakingTaskTitle('多益口說－朗讀短文')).toBe('朗讀短文');
  expect(speakingTaskTitle('雅思口說：週末旅行')).toBe('週末旅行');
  expect(speakingExamName('TOEFL iBT Speaking | Week 4')).toBe('Week 4');
  expect(speakingExamName('第三週口說練習')).toBe('第三週口說練習');
  expect(speakingTaskTitle('Booking a hotel room')).toBe('Booking a hotel room');
});
