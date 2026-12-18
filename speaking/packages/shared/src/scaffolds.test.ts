import { describe, expect, it } from 'vitest';
import { openScaffolds, scaffoldRows } from './scaffolds.js';

const details = (scores: Record<string, number>) => ({ cafp: { rubricVersion: 'cafp-v1', scale: 5, overall: 3, dimensions: Object.entries(scores).map(([dimension, score]) => ({ dimension, score, comment: '', evidence: '' })), revisions: [] } });

describe('practice scaffolds', () => {
  it('maps CAFP scores to the four criteria and opens those below the threshold', () => {
    const rows = scaffoldRows(details({ complexity: 2, accuracy: 2.5, fluency: 4, pragmaticsCohesion: 3 }));
    expect(rows).toEqual([{ key: 'fluency', score: 4 }, { key: 'accuracy', score: 2.5 }, { key: 'complexity', score: 2 }, { key: 'task', score: 3 }]);
    expect(openScaffolds(rows, 3)).toEqual(['accuracy', 'complexity']);
    expect(openScaffolds(rows, 5)).toHaveLength(4);
  });
  it('opens nothing without a CAFP score', () => {
    expect(scaffoldRows({})).toBeNull();
    expect(openScaffolds(null, 3)).toEqual([]);
  });
});
