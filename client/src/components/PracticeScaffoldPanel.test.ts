import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SCAFFOLD_CRITERIA } from '../utils/practiceScaffolds';
import PracticeScaffoldPanel, { type ActivityItem, type ActivityRow } from './PracticeScaffoldPanel';

function panel(taskScore: ActivityRow['score'], scaffolds: ActivityItem['scaffolds'] = []) {
  const rows = SCAFFOLD_CRITERIA.map(key => ({
    key, score: key === 'task' ? taskScore : 3, zh: '', en: '',
  }));
  return renderToStaticMarkup(createElement(PracticeScaffoldPanel, {
    previous: { questionId: 1, preTest: true, grade: { rows, level: 'A1' }, scaffolds: [] },
    item: { questionId: 2, preTest: false, grade: null, scaffolds },
    threshold: 3,
    en: false,
  }));
}

it('only reports success for four passing scores, even on a question with no configured hints', () => {
  expect(panel(3)).toContain('四項分數都達到 3 分');
  expect(panel(1)).toContain('這一題未提供對應的輔助');
  expect(panel('NA')).toContain('上一題的評分不完整');
  expect(panel('REVIEW')).toContain('上一題的評分不完整');
});

it('shows the matching hint and previous score when the teacher supplied one', () => {
  const html = panel(1, [{ key: 'task', score: 1, text: '請寫出具體的例子。' }]);
  expect(html).toContain('任務完成：上一題 1 分，低於 3 分');
  expect(html).toContain('請寫出具體的例子。');
  expect(html).not.toContain('未提供');
});
