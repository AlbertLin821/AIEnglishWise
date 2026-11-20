import { describe, expect, it } from 'vitest';
import { reconcileTaskLines } from '../../../speaking/apps/web/src/lib/task-editing';

const original = [
  { text: 'First question', no: 1, answerSec: 12, reference: 'original A' },
  { text: 'Second question', no: 2, answerSec: 45, reference: 'original B' },
];
const edit = (value: string, previous = original) => reconcileTaskLines(previous, value,
  (text, position) => ({ text, no: position + 1, answerSec: 15, reference: 'new' }),
  (item, position) => ({ ...item, no: position + 1 }),
);

describe('question editing preserves existing assessment settings', () => {
  it('does not overwrite custom time or references when correcting text', () => {
    expect(edit('Corrected first question\nSecond question')).toEqual([
      { ...original[0], text: 'Corrected first question' }, original[1],
    ]);
  });
  it('keeps the remaining question settings when an earlier line is removed', () => {
    expect(edit('Second question')).toEqual([{ ...original[1], no: 1 }]);
  });
  it('uses defaults only for a newly inserted question', () => {
    expect(edit('New question\nFirst question\nSecond question')).toEqual([
      { text: 'New question', no: 1, answerSec: 15, reference: 'new' },
      { ...original[0], no: 2 }, { ...original[1], no: 3 },
    ]);
  });
  it('moves settings with a reordered question', () => {
    expect(edit('Second question\nFirst question')).toEqual([
      { ...original[1], no: 1 }, { ...original[0], no: 2 },
    ]);
  });
  it('does not reuse the same settings object for duplicate text', () => {
    const duplicates = original.map(item => ({ ...item, text: 'Same question' }));
    expect(edit('Same question\nSame question', duplicates).map(item => item.answerSec)).toEqual([12, 45]);
  });
  it('keeps an unfinished blank line without mutating the original questions', () => {
    const snapshot = structuredClone(original);
    const result = edit('First question\n\nSecond question');
    expect(result).toHaveLength(3);
    expect(result[1].text).toBe('');
    expect(result[2].answerSec).toBe(45);
    expect(original).toEqual(snapshot);
  });
});
