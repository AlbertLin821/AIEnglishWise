import { describe, expect, it } from 'vitest';

import { DEFAULT_TIMING, formatDuration } from './timing.js';
import { AUTHORING_TASK_TYPES, TASK_TYPES, TASK_TYPE_EXAM, TASK_TYPE_LABEL } from './task-types.js';
import { LOCALES, isLocale } from './locales.js';

describe('題型時間規格', () => {
  it('每種題型都有預設時間設定', () => {
    for (const taskType of TASK_TYPES) {
      expect(DEFAULT_TIMING[taskType], taskType).toBeDefined();
      expect(Object.keys(DEFAULT_TIMING[taskType]).length, taskType).toBeGreaterThan(0);
    }
  });

  it('倒數時間都是正整數秒', () => {
    for (const [taskType, timing] of Object.entries(DEFAULT_TIMING)) {
      for (const [key, value] of Object.entries(timing)) {
        if (value === undefined) continue;
        expect(Number.isInteger(value), `${taskType}.${key}`).toBe(true);
        expect(value, `${taskType}.${key}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('formatDuration', () => {
  it('補零輸出 mm:ss', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(5)).toBe('00:05');
    expect(formatDuration(65)).toBe('01:05');
    expect(formatDuration(300)).toBe('05:00');
  });

  it('負數視為零', () => {
    expect(formatDuration(-10)).toBe('00:00');
  });
});

describe('題型與考試對應', () => {
  it('每種題型都對應到一種考試', () => {
    for (const taskType of TASK_TYPES) {
      expect(TASK_TYPE_EXAM[taskType]).toBeDefined();
      expect(TASK_TYPE_LABEL[taskType]).toBeTruthy();
    }
  });
});

describe('語言', () => {
  it('只接受支援的語言代碼', () => {
    for (const locale of LOCALES) {
      expect(isLocale(locale)).toBe(true);
    }
    expect(isLocale('fr')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});
it('new authoring offers exactly eight types and preserves the requested durations', () => {
  expect(AUTHORING_TASK_TYPES).toHaveLength(8);
  expect(AUTHORING_TASK_TYPES).not.toContain('IELTS_PART_1');
  expect(AUTHORING_TASK_TYPES).not.toContain('IELTS_PART_3');
  expect(AUTHORING_TASK_TYPES).toContain('IELTS_PART_2');
  expect(DEFAULT_TIMING.IELTS_PART_2.answerSec).toBe(180);
  expect(DEFAULT_TIMING.EXPRESS_OPINION.answerSec).toBe(60);
  expect(DEFAULT_TIMING.IELTS_PART_3.answerSec).toBe(180);
});
