import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CurrentStage, HistorySummary, PreviousResult, score } from './AdaptiveProgress.js';
import { scaffolds, type Translate } from './adaptiveWriting.js';

const zh: Translate = (value) => value;
const en: Translate = (_, value) => value;
const vi: Translate = (_, __, value) => value;
const plan = {
  index: 1,
  count: 6,
  available: 2,
  threshold: 4,
  start: 'B1',
  difficulty: 'standard',
  focus: 'grammaticalRangeAccuracy',
} as const;
const previous = {
  level: 'B1',
  start: '',
  overall: 70,
  opened: 0,
  available: 0,
  rows: scaffolds.map((key, i) => ({ key, score: [5, 3, 4, 2][i]! })),
  diagnosis: {
    priority: [scaffolds[3], scaffolds[1]],
    threshold: 4,
    reasonZh: '確認動詞形式。',
    reasonEn: 'Check the verb form.',
  },
};

describe('adaptive progress', () => {
  it('shows one practice number and keeps the full sequence count in a closed disclosure', () => {
    const heading = renderToStaticMarkup(<CurrentStage plan={plan} t={zh} />);
    expect(heading).toContain('練習 1');
    expect(heading).toContain('句型與文法');
    expect(heading).not.toContain('2/6');
    const result = renderToStaticMarkup(<PreviousResult plan={plan} previous={previous} t={zh} />);
    expect(result).toContain('查看上次結果');
    expect(result).not.toMatch(/<details[^>]* open/);
    expect(result).toContain('2/6');
    expect(result).toContain('70 / 100');
    expect(result.match(/<dd>/g)).toHaveLength(4);
    expect(result).toContain('2 未達標');
    expect(result).toContain('確認動詞形式。');
  });

  it('only draws a CEFR arrow for a level change and counts the fourth hint', () => {
    const history = renderToStaticMarkup(
      <HistorySummary
        t={zh}
        total={6}
        threshold={4}
        rows={[
          previous,
          { ...previous, start: 'B1' },
          {
            ...previous,
            start: 'B1',
            level: 'B2',
            opened: 8,
            available: 4,
            difficulty: 'challenge',
          },
        ]}
      />,
    );
    expect(history).toContain('<td>B1</td>');
    expect(history).toContain('B1 → ');
    expect(history.match(/→/g)).toHaveLength(1);
    expect(history).toContain('無提示');
    expect(history).toContain('1 / 4');
    expect(history).toContain('進階');
    expect(history.indexOf('CEFR 為 AI')).toBeGreaterThan(history.indexOf('</table>'));
  });

  it('preserves legacy and speaking results without a writing threshold', () => {
    const html = renderToStaticMarkup(
      <HistorySummary
        rows={[{ ...previous, opened: 5, available: 3, overall: null }]}
        total={3}
        t={en}
      />,
    );
    expect(html).toContain('Needs review');
    expect(html).toContain('2 / 3');
    expect(html).not.toMatch(/Target|需複核/);
    expect(score(0, en)).toBe('0');
    expect(score('NA', vi)).toBe('Không áp dụng');
  });

  it('uses the selected language for interface labels and leaves feedback unchanged', () => {
    const result = renderToStaticMarkup(<PreviousResult plan={plan} previous={previous} t={vi} />);
    expect(result).toContain('Xem kết quả lần trước');
    expect(result).toContain('Ngữ pháp');
    expect(result).toContain('Check the verb form.');
    expect(result).not.toMatch(/文法|Grammar|未達標/);
  });
});
