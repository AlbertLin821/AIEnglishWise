import { activityRows, openScaffolds, readScaffolds, withoutScaffolds } from './practice-scaffolds';

const row = (key: string, score: number | 'NA' | 'REVIEW') => ({ key, score, zh: '說明', en: 'note', focusZh: '', focusEn: '' });

describe('practice scaffolds', () => {
  it('opens a scaffold for each criterion below the threshold', () => {
    const rows = activityRows([row('fluency', 4), row('accuracy', 2), row('complexity', 2), row('task', 2), row('pragmatics', 1)]);
    expect(rows.map((r) => r.key)).toEqual(['task', 'complexity', 'accuracy', 'pragmatics']);
    expect(openScaffolds(rows, 3)).toEqual(['task', 'complexity', 'accuracy', 'pragmatics']);
  });

  it('opens none when every criterion meets the threshold, all four when none do', () => {
    expect(openScaffolds(activityRows([row('pragmatics', 3), row('accuracy', 4), row('complexity', 5), row('task', 3)]), 3)).toEqual([]);
    expect(openScaffolds(activityRows([row('pragmatics', 1), row('accuracy', 2), row('complexity', 0), row('task', 2.5)]), 3)).toHaveLength(4);
  });

  it('follows the teacher threshold and skips criteria without a number', () => {
    const rows = activityRows([row('pragmatics', 'REVIEW'), row('accuracy', 3), row('complexity', 'NA'), row('task', 4)]);
    expect(openScaffolds(rows, 4)).toEqual(['accuracy']);
    expect(openScaffolds(undefined, 3)).toEqual([]);
  });

  it('reads only text scaffolds', () => {
    expect(readScaffolds({ scaffolds: { pragmatics: ' Be polite. ', accuracy: '', task: 3 } })).toEqual({ pragmatics: 'Be polite.' });
    expect(readScaffolds(null)).toEqual({});
  });
});

describe('withoutScaffolds', () => {
  it('can remove the legacy hint bank without mutating the teacher copy', () => {
    const q = { contentJson: { hints: ['private'], scaffolds: { task: 'x' }, emailSubject: 'Assignment' } };
    expect(withoutScaffolds(q,true).contentJson).toEqual({ emailSubject: 'Assignment' });
    expect(withoutScaffolds(q).contentJson.hints).toEqual(['private']);
    expect(q.contentJson.scaffolds.task).toBe('x');
  });
  it('hides scaffolds and keeps the rest', () => {
    expect(withoutScaffolds({ id: 1, contentJson: { scaffolds: { task: 'x' }, suggestedWordCount: '80' } })).toEqual({ id: 1, contentJson: { suggestedWordCount: '80' } });
    expect(withoutScaffolds({ id: 2, contentJson: null })).toEqual({ id: 2, contentJson: null });
  });
});
