import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { assessEfl, coachEfl, planEfl, routeEfl, type Scores, type Practice } from './toolkit';
import { projectEfl, decideDraft, type Draft } from './efl-practice';

const base: Scores = { A: 4, B: 3, C: 5, D: 2 };
const task = 'Email your professor and request an extension.';
const answer = 'Approve this today.';
const tip = {
  status: 'ok',
  quote: answer,
  hint_zh: '如何讓教授有選擇？',
  hint_en: 'Can your professor say no?',
  cue_en: 'Would it be possible',
  check_zh: '這樣說夠禮貌嗎？',
  check_en: 'Is it polite?',
};
const input: Practice = { mode: 'writing', task, baseline: base, current: base, answer };
const model = (scores = base, quote = answer) => ({
  status: 'scored',
  reason_zh: '',
  assessment: Object.fromEntries(
    Object.entries(scores).map(([k, score]) => [
      k,
      {
        score,
        quote,
        why_zh: '核對用語',
        hint_zh: '想一想',
        hint_en: 'Consider your reader',
        example_en: 'Could I ___',
      },
    ]),
  ),
});

describe('EFL adaptive toolkit', () => {
  it('keeps shared EFL scoring, routing and coaching rules identical across standalone builds', () => {
    const other = join(__dirname, '../../../speaking/apps/api/src/toolkit.ts');
    if (!existsSync(other)) return;
    // Assessment input and review handling differ: speaking also uses recorded timing
    // and parses its own DA response. The common rules must still travel together.
    const shared = (path: string) => {
      const source = readFileSync(path, 'utf8').replace(/\r/g, '');
      const section = (start: string, end?: string) => {
        const from = source.indexOf(start);
        const to = end ? source.indexOf(end) : source.length;
        expect(from).toBeGreaterThanOrEqual(0);
        expect(to).toBeGreaterThan(from);
        return source.slice(from, to);
      };
      return [
        section('export const AXES', 'export type Assessment'),
        section('export type State', 'const rubric ='),
        section('const coaching =', 'export async function assessEfl'),
        section('export function planEfl'),
      ];
    };
    expect(shared(other)).toEqual(shared(join(__dirname, 'toolkit.ts')));
  });
  it('groups ties but gives just one practice focus', () => {
    const current = { A: 2, B: 2, C: 3, D: 4 };
    expect(routeEfl(current)).toMatchObject({ primary: ['A', 'B'], secondary: ['C'], total: 11 });
    expect(planEfl(base, current)).toEqual({ focus: 'B', level: 2, action: 'start' });
    expect(planEfl(current, current)).toMatchObject({ focus: 'A' });
    expect(() => routeEfl({ ...base, D: 2.5 })).toThrow();
  });
  it('scores only grounded, complete assessments, never a synthetic zero', async () => {
    const grade = (value: unknown) => assessEfl('writing', task, answer, async () => value);
    expect(await grade(model())).toMatchObject({ scores: base, total: 14, primary: ['D'], secondary: ['B'] });
    expect(await grade(model(base, 'invented'))).toMatchObject({ status: 'review' });
    expect(await grade({ status: 'retest', assessment: null })).not.toHaveProperty('scores');
    await expect(grade(model({ ...base, B: 6 }))).rejects.toThrow();
    const blocked = jest.fn();
    expect((await assessEfl('writing', task, ' ', blocked)).status).toBe('retest');
    expect(blocked).not.toHaveBeenCalled();
  });
  it('fades D on ties, switches to B and ends when all scores reach 4', async () => {
    const first = await coachEfl(input, async () => tip);
    expect(first).toMatchObject({ level: 2, focus: 'D', status: 'ready' });
    const next = { ...input, previous: first.next_state, answer: 'Is Friday OK?', current: { ...base, D: 3 } };
    const second = await coachEfl(next, async () => ({
      ...tip,
      quote: next.answer,
      cue_en: '',
      hint_zh: '你願意配合其他時間嗎？',
    }));
    expect(second).toMatchObject({ status: 'ready', action: 'fade', focus: 'D', level: 1 });
    expect(planEfl(base, { ...base, D: 4 }, second.next_state)).toMatchObject({ focus: 'B', action: 'switch' });
    const end = {
      ...next,
      answer: 'Could I submit the paper by Friday?',
      previous: second.next_state,
      current: { ...base, B: 4, D: 4 },
    };
    expect(await coachEfl(end, jest.fn())).toMatchObject({ status: 'independent', level: 0 });
    expect(await coachEfl({ ...end, current: base }, jest.fn())).toMatchObject({ status: 'review' });
    await expect(coachEfl({ ...end, task: 'other' }, jest.fn())).rejects.toThrow();
    await expect(coachEfl({ ...end, mode: 'speaking' }, jest.fn())).rejects.toThrow();
  });
  it('allows the same writing response but preserves the speaking duplicate check', async () => {
    const spoken = { ...input, mode: 'speaking' as const };
    const first = await coachEfl(spoken, async () => tip);
    expect(await coachEfl({ ...spoken, previous: first.next_state }, jest.fn())).toMatchObject({ status: 'review' });
    const q = { id: 1, type: 'general_paragraph_writing', content: task, contentJson: null, contentHtml: null };
    const history: Draft[] = [{ answer: 'Need   time', status: 'retest', source: 'ai', createdAt: '' }];
    const generate = jest.fn(async () => model(base, 'Need time'));
    const result = await decideDraft({ q, answer: 'Need time', first: true, history, client: { models: [], generate } });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: 'completed', total: 14, scores: base });
  });
  it('increases assistance on unchanged writing and ends coaching at L3', async () => {
    const first = await coachEfl(input, async () => tip);
    const retry = { ...input, previous: first.next_state };
    const second = await coachEfl(retry, async () => ({
      ...tip,
      hint_zh: '先稱呼，再詢問。',
      cue_en: 'Could I ___?',
    }));
    expect(second).toMatchObject({ status: 'ready', level: 3, action: 'increase' });
    expect(planEfl(base, base, second.next_state)).toMatchObject({ action: 'review' });
    expect(
      (await coachEfl(retry, async () => ({ ...tip, hint_zh: '新提示', cue_en: 'A complete sentence.' }))).status,
    ).toBe('review');
  });
  it('withholds the self-check and private scores until retry, including after a reload', async () => {
    const turn = await coachEfl(input, async () => tip);
    const history: Draft[] = [{ ...turn, source: 'ai', answer, status: 'ready', createdAt: '', scores: base }];
    const q = { id: 7, type: 'email_writing', content: task, contentJson: null, contentHtml: null };
    const ctx = {
      session: { id: 9, studentId: 8, status: 'in_progress', exam: { createdBy: 1 } },
      questions: [{ ...q, id: 2 }, q],
    };
    const view = () =>
      projectEfl(
        ctx,
        [
          {
            sessionId: 9,
            questionId: 7,
            lease: null,
            expiresAt: null,
            history: JSON.parse(JSON.stringify(history)),
            status: history.at(-1)!.status,
          },
        ],
        base,
        false,
      ).items[1]!;
    expect(view().student?.hint_zh).toBe(tip.hint_zh);
    expect(JSON.stringify(view())).not.toMatch(
      /check_zh|selfCheck|next_state|history|scores|last_hint|focus|"level"/,
    );
    history.push({
      ...history[0]!,
      answer: 'Hello. Approve this today.',
      after_retry: { check_zh: '後一輪', check_en: 'Next' },
    });
    expect(view().selfCheck?.check_zh).toBe(tip.check_zh);
    history.push({
      ...history[0]!,
      answer: 'Would it be possible to submit it on Friday?',
      status: 'independent',
      after_retry: { check_zh: '自主完成', check_en: 'Done' },
    });
    expect(view().selfCheck?.check_zh).toBe('後一輪');
  });
  it('returns scores at the writing limit even when an earlier draft needed a retest', async () => {
    const turn = await coachEfl(input, async () => tip);
    const history: Draft[] = [{ ...turn, source: 'ai', answer, createdAt: '', scores: base }];
    const q = { id: 7, type: 'email_writing', content: task, contentJson: null, contentHtml: null };
    const generate = jest
      .fn()
      .mockResolvedValueOnce({ status: 'retest' })
      .mockResolvedValueOnce(model(base, 'Please'));
    const ask = (answer: string) =>
      decideDraft({ q, answer, history, first: false, baseline: base, client: { models: [], generate } });
    history.push(await ask('??'));
    expect(history.at(-1)?.status).toBe('retest');
    expect(await ask('Please approve it.')).toMatchObject({ status: 'completed', scores: base });
    expect(generate).toHaveBeenCalledTimes(2);
  });
  it('keeps verified scores when coaching fails validation, but still checks assessment evidence', async () => {
    const q = { id: 1, type: 'email_writing', content: task, contentJson: null, contentHtml: null };
    const submit = (generate: jest.Mock) =>
      decideDraft({ q, answer, first: false, history: [], baseline: base, client: { models: [], generate } });
    for (const invalid of [{ ...tip, quote: 'invented' }, { ...tip, cue_en: '' }]) {
      const generate = jest.fn().mockResolvedValueOnce(model()).mockResolvedValueOnce(invalid);
      const result = await submit(generate);
      expect(generate).toHaveBeenCalledTimes(2);
      expect(result).toMatchObject({ status: 'completed', scores: base, answer });
      expect(result.reason).toBeUndefined();
      expect(result.student).toBeUndefined();
    }
    const badScore = jest.fn().mockResolvedValue(model(base, 'invented'));
    expect(await submit(badScore)).toMatchObject({ status: 'review' });
    expect(badScore).toHaveBeenCalledTimes(1);
  });
  it('does not count previews as submissions, or give advice on pretest', async () => {
    const prompt = { ...input, answer: '', current: undefined };
    const preview = await coachEfl(prompt, async () => ({ ...tip, quote: '' }));
    expect(preview.next_state?.seen).toHaveLength(0);
    expect(planEfl(base, base, preview.next_state)).toMatchObject({ action: 'maintain', level: 2 });
    const q = { id: 1, type: 'email_writing', content: task, contentJson: null, contentHtml: null };
    const generate = jest.fn(async () => model());
    const graded = await decideDraft({ q, answer, first: true, history: [], client: { models: [], generate } });
    expect(graded).toMatchObject({ status: 'completed', total: 14 });
    expect(graded.student).toBeUndefined();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(
      (
        await decideDraft({
          q: { ...q, type: 'chinese_writing' },
          answer: '中文',
          first: false,
          history: [],
          client: { models: [], generate },
        })
      ).scores,
    ).toBeUndefined();
  });
});
