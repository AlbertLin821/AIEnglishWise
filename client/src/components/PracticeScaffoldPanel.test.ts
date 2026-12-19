import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DIMENSION_KEYS, LEGACY_CRITERIA, SCAFFOLD_CRITERIA, slotsToScaffolds } from '../utils/practiceScaffolds';
import PracticeScaffoldPanel, { type ActivityItem, type ActivityRow } from './PracticeScaffoldPanel';

function panel(taskScore: ActivityRow['score'], scaffolds: ActivityItem['scaffolds'] = []) {
  const rows = LEGACY_CRITERIA.map(key => ({
    key, score: key === 'task' ? taskScore : 3, zh: key === 'task' ? '理由需要補充' : '其他評語', en: '', quote: 'I like it.',
  }));
  return renderToStaticMarkup(createElement(PracticeScaffoldPanel, {
    previous: { questionId: 1, preTest: true, grade: { rows, level: 'A1' }, scaffolds: [] },
    item: { questionId: 2, preTest: false, grade: null, scaffolds },
    threshold: 3,
    en: false,
  }));
}

it('only reports success for four passing scores, even on a question with no configured hints', () => {
  expect(panel(3)).toContain('上一題各項都達到 3 分');
  expect(panel(1)).toContain('老師未提供這項輔助');
  expect(panel(1)).not.toContain('各項都達到');
  expect(panel('NA')).toContain('上一題的評分不完整');
  expect(panel('REVIEW')).toContain('上一題的評分不完整');
});

it('shows the matching hint and previous score when the teacher supplied one', () => {
  const html = panel(1, [{ key: 'task', score: 1, text: '請寫出具體的例子。' }]);
  expect(html).toContain('需要輔助 · 1/5');
  expect(panel(3)).toContain('已達標 · 3/5');
  expect(html).toContain('請寫出具體的例子。');
  expect(html).toContain('I like it.');
  expect(html).toContain('理由需要補充');
  expect(html).not.toContain('其他評語');
  expect(html.indexOf('理由需要補充')).toBeLessThan(html.indexOf('這一題怎麼改'));
  expect(html).toContain('<details open="">');
  expect(html).not.toContain('未提供');
});

it('explains the last mistake with the student\'s own sentence, then what to do this time', () => {
  const html = panel(1, [{ key: 'task', score: 1, text: '老師寫的提示', guide: {
    mistake: '你在上一次的練習中只寫了結論。', examples: ['I like it.'], steps: ['先寫一個原因。'],
    grammar: 'because 後面接原因。', vocabulary: ['because — 因為'], more: '第一步：想一個原因。',
  } }]);
  for (const text of ['你在上一次的練習中只寫了結論。', '你寫的句子', '這一次你可以', '先寫一個原因。', '文法補充', '單字補充', 'because — 因為', '老師的提示', '看更仔細的說明', '第一步：想一個原因。']) expect(html).toContain(text);
  expect(html.indexOf('你在上一次的練習中')).toBeLessThan(html.indexOf('這一次你可以'));
  expect(html).not.toContain('這一題怎麼改');
});

it('renders all five dimensions, the quote, one action and a self-check, with a stretch goal at 4', () => {
  const dimensions = SCAFFOLD_CRITERIA.map((key, i) => ({
    key: DIMENSION_KEYS[key], label: key === 'organization' ? 'Organization & Coherence（組織與連貫性）' : key,
    score: i ? 4 as const : 3 as const, max_score: 4 as const, needs_support: !i, quote: 'I like it.',
    diagnosis: i ? '已能獨立完成。' : '缺少例子。', action_hint: i ? '換個角度再寫一次。' : '請補充例子，例如 For instance, ___.',
    self_check: '有回應讀者的疑問嗎？',
  }));
  const item = { questionId: 2, preTest: false, grade: null, scaffolds: [{ key: 'task' as const, score: 3, text: '老師補充說明' }], overall_summary: '先舉一個例子。', dimensions };
  const render = (preTest: boolean) => renderToStaticMarkup(createElement(PracticeScaffoldPanel, {
    item: { ...item, preTest }, threshold: 2, en: false,
  }));
  const html = render(false);
  for (const part of ['懂你的 AI 小老師', '先舉一個例子。', '組織與連貫性', '上一題診斷', 'I like it.', '這一題怎麼改', 'For instance, ___.', '老師補充說明', '自我檢查', '進階目標']) expect(html).toContain(part);
  expect(html.match(/需要輔助 · 3\/4/g)).toHaveLength(1);
  expect(html.match(/獨立完成 · 4\/4/g)).toHaveLength(4);
  expect(render(true)).not.toContain('進階目標');
  expect(render(true)).not.toContain('I like it.');
});

it('keeps historical teacher prompts mapped to the original four criteria', () => {
  expect(slotsToScaffolds(['a', 'b', 'c', 'd'])).toEqual({task:'a', complexity:'b', accuracy:'c', pragmatics:'d'});
  expect(slotsToScaffolds(['a', 'new', 'b', 'c', 'd']).organization).toBe('new');
});
