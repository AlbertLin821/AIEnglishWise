import { describe, expect, it } from 'vitest';
import { criterionEvidence, verifiedExcerpts } from './writingEvidence';

describe('writing evidence', () => {
  const answer = 'I’d choose a quiz show. We can share our ideas and build confidence.';
  const en = ['Evidence: "share our ideas", "build confidence..."', 'Comment: Good detail.'];
  const zh = ['證據：「分享想法」、「建立信心」', '評論：細節具體。'];

  it('retains the same original excerpts and localizes only the commentary', () => {
    for (const lines of [en, zh]) {
      expect(criterionEvidence(answer, lines, [en, zh])).toEqual({
        quotes: ['share our ideas', 'build confidence'],
        observations: [],
        comments: [lines[1]],
      });
    }
  });

  it('preserves the punctuation actually typed, including smart quotes', () => {
    expect(verifiedExcerpts(answer, '"I\'d choose a quiz show."')).toEqual(['I’d choose a quiz show.']);
    expect(verifiedExcerpts(answer, '「share our ideas」')).toEqual(['share our ideas']);
  });

  it('does not attribute a translation, paraphrase or corrected phrase to the student', () => {
    expect(verifiedExcerpts(answer, '「舉辦問答比賽」')).toEqual([]);
    expect(verifiedExcerpts(answer, '“I would choose a quiz show.”')).toEqual([]);
    expect(criterionEvidence(answer, ['證據：主旨明確。'], [['Evidence: Clear argument.']])).toEqual({
      quotes: [], observations: ['主旨明確。'], comments: [],
    });
  });

  it('can use a matching excerpt when there is only one language', () => {
    expect(criterionEvidence(answer, ['證據：We can share our ideas'], []).quotes).toEqual(['We can share our ideas']);
    expect(criterionEvidence(answer, ['評論：很好。'], []).quotes).toEqual([]);
  });
});
