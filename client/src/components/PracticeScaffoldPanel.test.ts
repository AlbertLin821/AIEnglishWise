import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SCAFFOLD_CRITERIA } from '../utils/practiceScaffolds';
import PracticeScaffoldPanel, { type ActivityItem, type ActivityRow } from './PracticeScaffoldPanel';

function panel(taskScore: ActivityRow['score'], scaffolds: ActivityItem['scaffolds'] = []) {
  const rows = SCAFFOLD_CRITERIA.map(key => ({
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
  expect(panel(3)).toContain('上一題四項都達到 3 分');
  expect(panel(1)).toContain('老師未提供這項輔助');
  expect(panel(1)).not.toContain('四項都達到');
  expect(panel('NA')).toContain('上一題的評分不完整');
  expect(panel('REVIEW')).toContain('上一題的評分不完整');
});

it('shows the matching hint and previous score when the teacher supplied one', () => {
  const html = panel(1, [{ key: 'task', score: 1, text: '請寫出具體的例子。' }]);
  expect(html).toContain('需要輔助 · 1/3');
  expect(panel(3)).toContain('已達標 · 3/3');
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
