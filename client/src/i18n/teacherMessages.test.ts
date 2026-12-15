import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getTeacherString } from './teacherMessages';

describe('teacher translations', () => {
  it('resolves every literal translation key used by teacher pages in both languages', () => {
    const directory = join(dirname(fileURLToPath(import.meta.url)), '../pages/teacher');
    const missing: string[] = [];
    for (const file of readdirSync(directory).filter((name) => name.endsWith('.tsx'))) {
      const source = readFileSync(join(directory, file), 'utf8');
      for (const [, key] of source.matchAll(/\bt\(['"]([\w.]+)['"]/g)) {
        for (const locale of ['zh-TW', 'en'] as const) {
          if (getTeacherString(locale, key) === key) missing.push(`${locale}: ${key} (${file})`);
        }
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });
  it('translates Vietnamese workspace labels and keeps interpolation and fallback', () => {
    expect(getTeacherString('vi','results.status.queued')).toBe('Đang chờ');
    expect(getTeacherString('vi','exams.minutes',{count:15})).toBe('15 phút');
    expect(getTeacherString('vi','accounts.currentList')).toBe(getTeacherString('en','accounts.currentList'));
  });
  it('uses the actual class import response counts', () => {
    expect(getTeacherString('zh-TW', 'classes.classImportDone', { created: 2, updated: 1, skipped: 3 })).toContain('新增 2 筆、更新 1 筆、略過重複 3 筆');
  });
});
