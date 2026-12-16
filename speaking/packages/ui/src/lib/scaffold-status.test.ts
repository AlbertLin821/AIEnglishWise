import { SCAFFOLD_CRITERIA } from '@speakingwise/shared';
import { expect, it } from 'vitest';
import { emptyScaffoldStatus } from './scaffold-status.js';

const passing = SCAFFOLD_CRITERIA.map(key => ({ key, score: 3 }));

it('requires a valid passing score on every criterion, including the fourth', () => {
  expect(emptyScaffoldStatus(passing, 3)).toBe('passed');
  expect(emptyScaffoldStatus(passing, 4)).toBe('unavailable');
  expect(emptyScaffoldStatus([...passing.slice(0, 3), { key: 'task', score: 0 }], 3)).toBe('unavailable');
  expect(emptyScaffoldStatus([...passing.slice(0, 3), passing[0]!], 3)).toBe('incomplete');
});

it('distinguishes missing grades and non-numeric scores from passing scores', () => {
  expect(emptyScaffoldStatus(undefined, 3)).toBe('waiting');
  expect(emptyScaffoldStatus([], 3)).toBe('incomplete');
  for (const score of [null, 'NA', 'REVIEW', Number.NaN, 6, -1] as const) {
    expect(emptyScaffoldStatus([...passing.slice(0, 3), { key: 'task', score }], 3)).toBe('incomplete');
  }
});
