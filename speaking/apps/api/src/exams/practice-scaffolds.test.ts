import { describe, expect, it, vi } from 'vitest';
import { PracticeScaffoldsService } from './practice-scaffolds.module.js';

const cafp = (scores: Record<string, number>) => ({ cafp: { rubricVersion: 'cafp-v1', scale: 5, overall: 3, dimensions: Object.entries(scores).map(([dimension, score]) => ({ dimension, score, comment: '', evidence: '' })), revisions: [] } });
const hints = ['Keep talking with linking words.', 'Check your verb tenses.', 'Add a because clause.', 'Answer every part of the question.']
  .map((text, i) => ({ level: i + 1, locale: 'ZH_TW', text }));

function setup(order: number, previousScore: Record<string, number> | null, aiSettings = {}) {
  const db = {
    task: {
      findFirst: vi.fn(async ({ where, orderBy }: { where: { id?: string }; orderBy?: unknown }) => {
        if (where.id) return { id: 't2', examId: 'e', order, aiSettings, hints };
        return orderBy && order > 0 ? { id: 't1', title: 'Pre-test' } : null;
      }),
      findUnique: vi.fn(async () => ({ examId: 'e', order })),
    },
    attempt: { findFirst: vi.fn(async () => (previousScore ? { score: { details: cafp(previousScore) } } : null)) },
  };
  return { service: new PracticeScaffoldsService(db as never), db };
}

describe('speaking practice scaffolds', () => {
  it('treats the first task as the pre-test', async () => {
    const { service } = setup(0, null);
    expect(await service.state({ id: 'u' }, 't2', 'zh-TW')).toEqual({ preTest: true, threshold: 3, previous: null, scaffolds: [] });
    expect(await service.isPreTest('t2')).toBe(true);
  });

  it('opens only the scaffolds below the threshold of the previous task', async () => {
    const { service } = setup(1, { complexity: 2, accuracy: 2.5, fluency: 4, pragmaticsCohesion: 3 });
    const state = await service.state({ id: 'u' }, 't2', 'zh-TW');
    expect(state.preTest).toBe(false);
    expect(state.scaffolds).toEqual([
      { key: 'accuracy', text: 'Check your verb tenses.', score: 2.5 },
      { key: 'complexity', text: 'Add a because clause.', score: 2 },
    ]);
  });

  it('follows the teacher threshold and gives nothing before the previous task is scored', async () => {
    const strict = setup(1, { complexity: 4, accuracy: 4, fluency: 4, pragmaticsCohesion: 4 }, { scaffoldThreshold: 5 });
    expect((await strict.service.state({ id: 'u' }, 't2', 'zh-TW')).scaffolds).toHaveLength(4);
    const unscored = setup(1, null);
    expect(await unscored.service.state({ id: 'u' }, 't2', 'zh-TW')).toMatchObject({ previous: null, scaffolds: [] });
  });
});
