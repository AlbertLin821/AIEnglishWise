import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { eflHold, isEflGrade, readEflScores } from '../utils/efl';
import type { ActivityItem, ActivityState } from './PracticeScaffoldPanel';
import { EflPracticePanel } from './EflPracticePanel';
import EflTeacherReview, { TeacherDecision } from './EflTeacherReview';

const scores = { A: 4, B: 3, C: 5, D: 2 };
const base: ActivityItem = { questionId: 4, preTest: false, efl: true, grade: null, scaffolds: [], status: 'new', round: 0 };
const student = { quote: 'Ask today.', hint_en: 'Try a question.', hint_zh: '改用問句。', cue_en: 'Could you ...?' };
const selfCheck = { check_zh: '語氣適當嗎？', check_en: 'Is the tone appropriate?' };
const hint: ActivityItem = { ...base, status: 'ready', focus: 'D', level: 2, student };
const noop = () => undefined;

function panel(item: ActivityItem, blank = true) {
  return renderToStaticMarkup(createElement(EflPracticePanel, {
    item, en: false, busy: false, blank, canPlan: true, preview: noop, refresh: noop,
  }));
}

it('keeps the pre-test independent even if a stale hint is present', () => {
  const html = panel({ ...hint, preTest: true, round: 1, selfCheck });
  expect(html).toContain('前測不提供提示');
  expect(html).not.toContain('依前測取得規劃提示');
  expect(html).not.toContain(student.hint_zh);
  expect(html).not.toContain(selfCheck.check_en);
});

it('allows optional planning only before writing, without revealing marks or the next self-check', () => {
  expect(panel(base)).toContain('依前測取得規劃提示');
  expect(panel(base, false)).not.toContain('依前測取得規劃提示');
  const html = panel({ ...hint, scores, selfCheck });
  for (const text of Object.values(student)) expect(html).toContain(text);
  for (const text of ['L2', '/ 20', selfCheck.check_en]) expect(html).not.toContain(text);
  expect(panel({ ...hint, round: 1, selfCheck })).toContain(selfCheck.check_en);
});

it('distinguishes independent planning, retry, review and completed responses', () => {
  expect(panel({ ...base, status: 'independent' })).toContain('請先獨立作答');
  expect(panel({ ...base, status: 'retest', reason: '請補寫' })).toContain('請補寫');
  expect(panel({ ...base, status: 'review' })).toContain('查看複核進度');
  const html = panel({ ...hint, round: 2, status: 'independent', scores, grade: { rows: [], level: '' }, selfCheck });
  expect(html).toContain('14 / 20');
  expect(html).toContain(selfCheck.check_zh);
  expect(html).not.toContain(student.cue_en);
});

it('shows the evidence and tied priorities to teachers and limits decisions by permission and exam type', () => {
  const review: ActivityState = { policy: 'efl-v2', threshold: 4, current: 0,
    items: [{ ...base, status: 'review', history: [{
      createdAt: '2026-12-16T10:00:00Z', source: 'ai', status: 'ready', answer: student.quote,
      student, level: 2, focus: 'D', primary: ['B', 'D'], scores: { ...scores, B: 2 },
      evidence: { D: { quote: student.quote, why_zh: '命令語氣' } }, after_retry: selfCheck,
    }] }] };
  const props = { sessionId: 1, en: false, onChange: noop };
  const render = (canReview: boolean) => renderToStaticMarkup(createElement(EflTeacherReview, { ...props, review, canReview }));
  expect(render(false)).not.toContain('<form');
  const html = render(true);
  for (const text of ['B 語言複雜度、D 語用適切性', '命令語氣', selfCheck.check_zh, '退回重答', '確認核定分數']) {
    expect(html).toContain(text);
  }
  const formal = renderToStaticMarkup(createElement(TeacherDecision, { ...props, questionId: 4, formal: true }));
  expect(formal).toContain('另行安排補測');
  expect(formal).not.toContain('退回重答');
});

it('recognizes pending formal answers and accepts only complete integer scores', () => {
  expect(isEflGrade('efl-v2:teacher')).toBe(true);
  expect(isEflGrade('old-model')).toBe(false);
  expect(eflHold('efl-v2:review', false)).toBe('等待教師複核');
  expect(eflHold('efl-v2:retest', false)).toBe('需要補測');
  expect(readEflScores(scores)).toEqual(scores);
  for (const D of [6, -1, 1.1, undefined, '3']) expect(readEflScores({ ...scores, D })).toBeUndefined();
});
