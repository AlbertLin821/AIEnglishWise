import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const context = { AEWAgg: {} };
runInNewContext(readFileSync(new URL('../../public/outcomes/agg.js', import.meta.url), 'utf8'), context);
type Marks = Record<string, number | string | null>;
const { aggregate, score, studentRows } = context.AEWAgg as {
  studentRows: (scope: unknown) => unknown[];
  aggregate: (items: ReturnType<typeof activity>[]) => { nComp: number; crit: unknown[]; bestCrit: unknown; pre: number; post: number };
  score: (scores: Marks) => number;
};
const activity = (pre: Marks, post: Marks) => ({ studentKey: 'a', r: { status: 'completed', pre, post } });
const original = { task: 3, complexity: 3, accuracy: 3, pragmatics: 3 };

it('includes organization in five-dimension averages, but leaves legacy results on four dimensions', () => {
  expect(score({ ...original, organization: 1 })).toBe(2.6);
  expect(score(original)).toBe(3);
  expect(aggregate([activity(original, original)]).crit).toHaveLength(4);
});

it('compares paired marks and counts only students with a score at both ends', () => {
  const result = aggregate([
    activity(original, { ...original, organization: 1 }),
    activity({ ...original, organization: 2 }, { ...original, organization: 4 }),
    activity({ task: null }, { task: 4 }),
  ]);
  expect(result.nComp).toBe(2);
  expect(result.crit).toHaveLength(5);
  expect(result.bestCrit).toEqual({ key: 'organization', n: 1, pre: 2, post: 4, delta: 2 });
  expect(result.pre).toBe(2.9);
  expect(result.post).toBe(3.1);
});

it('keeps completed single-task practices in class totals without inventing a gain', () => {
  const row = { studentKey: 'a', r: { studentId: 1, status: 'completed', pre: original, post: null } };
  const results = studentRows({ level: 'class', cls: { students: [{ id: 1, name: 'A' }] }, items: [row] });
  expect(results[0]).toMatchObject({ done: 1, total: 1, status: 'completed', gain: null });
});

it('calculates CEFR change only for paired levels and distinguishes Below A1', () => {
  const result = aggregate([
    activity({ ...original, cefr: 'Below A1' }, { ...original, cefr: 'A1' }),
    activity(original, original),
  ]);
  expect(result).toMatchObject({ nComp: 2, nCefr: 1, upRate: 1, topFlow: { from: 'Below A1', to: 'A1' } });
});
