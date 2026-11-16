import { mergeQuestionContentMeta, parseQuestionContentMeta } from './question-content.util';

describe('variable question hints', () => {
  it('preserves hints beyond three and sanitizes their contents', () => {
    const hints = Array.from({ length: 5 }, (_, i) => ({ level: i + 1, contentHtml: `<p>Hint ${i + 1}</p><script>alert(1)</script>` }));
    const parsed = parseQuestionContentMeta(mergeQuestionContentMeta({ hints }, {}));
    expect(parsed.hints).toHaveLength(5);
    expect(parsed.hints?.[4]).toMatchObject({ level: 5, contentHtml: '<p>Hint 5</p>' });
  });

  it('clears hints while preserving the question directions', () => {
    const saved = mergeQuestionContentMeta({ hints: [{ level: 1, contentHtml: 'Hint' }], directionsHtml: 'Write.' }, { hints: [] });
    expect(parseQuestionContentMeta(saved).hints ?? []).toEqual([]);
    expect(parseQuestionContentMeta(saved).directionsHtml).toBe('Write.');
  });
});
