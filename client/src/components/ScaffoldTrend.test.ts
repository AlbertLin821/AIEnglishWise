import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ScaffoldTrendView, type ScaffoldHistory } from './ScaffoldTrend';

const item = (n: number, preTest = false) => ({ sessionId: 1, questionId: n, examTitle: 'Set', attemptNo: 1, createdAt: '', preTest, scaffoldCount: preTest ? 0 : n });

it('shows the drop in scaffolds and one bar per activity, leaving out the pre-test', () => {
  const history: ScaffoldHistory = { items: [item(0, true), item(4), item(3), item(1)], summary: { activities: 3, early: 4, late: 1, change: -75 } };
  const html = renderToStaticMarkup(createElement(ScaffoldTrendView, { history, en: false }));
  expect(html).toContain('-75%');
  expect(html).toContain('需要的輔助變少了');
  expect(html).toContain('4.0 → 1.0');
  expect(html.match(/scaffold-trend__bar"/g)).toHaveLength(3);
});

it('explains when there is not enough data', () => {
  const history: ScaffoldHistory = { items: [item(0, true)], summary: { activities: 0, early: null, late: null, change: null } };
  expect(renderToStaticMarkup(createElement(ScaffoldTrendView, { history, en: false }))).toContain('至少完成兩題');
});
