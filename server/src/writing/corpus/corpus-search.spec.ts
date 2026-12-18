import { parseCorpusQuery, stemsOf } from './corpus-text';
import { searchRows, type SentenceRow } from './corpus-search';

const row = (text: string, title = 'Doc'): SentenceRow => ({ text, stems: stemsOf(text), title });
const q = (raw: string) => parseCorpusQuery(raw)!;

describe('searchRows', () => {
  it('finds every word form, counts neighbours and centres the match', () => {
    const result = searchRows([
      row('I sincerely apologize for the delay.', 'Email A'),
      row('We apologized for the late reply.', 'Email B'),
      row('Please accept my apology.'),
    ], q('Apologize'));
    expect(result).toMatchObject({ query: 'apologize', total: 2, capped: false });
    expect(result.before).toEqual([{ word: 'sincerely', count: 1 }, { word: 'we', count: 1 }]);
    expect(result.after).toEqual([{ word: 'for', count: 2 }]);
    expect(result.lines).toEqual([
      { left: 'I sincerely', match: 'apologize', right: 'for the delay.', title: 'Email A' },
      { left: 'We', match: 'apologized', right: 'for the late reply.', title: 'Email B' },
    ]);
  });

  it('matches a phrase only when its words are adjacent and in order', () => {
    const result = searchRows([
      row('I apologized for it.'), row('For once, apologize.'), row('I apologize sincerely for it.'),
    ], q('apologize for'));
    expect(result.total).toBe(1);
    expect(result.lines[0]).toMatchObject({ left: 'I', match: 'apologized for', right: 'it.' });
    expect(result.after).toEqual([{ word: 'it', count: 1 }]);
  });

  it('counts two hits in one sentence and has no neighbour at the sentence edge', () => {
    const result = searchRows([row('Call me, then call her')], q('call'));
    expect(result.total).toBe(2);
    expect(result.before).toEqual([{ word: 'then', count: 1 }]);
    expect(result.after).toEqual([{ word: 'her', count: 1 }, { word: 'me', count: 1 }]);
    expect(result.lines.map((l) => [l.left, l.match, l.right])).toEqual([['', 'Call', 'me, then call her'], ['Call me, then', 'call', 'her']]);
  });

  it('stops at 1000 hits, shows 50 lines and says it was capped', () => {
    const result = searchRows(Array.from({ length: 1200 }, () => row('We agree.')), q('agree'));
    expect(result).toMatchObject({ total: 1000, capped: true });
    expect(result.lines).toHaveLength(50);
    expect(result.before).toEqual([{ word: 'we', count: 1000 }]);
    expect(searchRows([row('We agree.')], q('agree'), { truncated: true }).capped).toBe(true);
  });

  it('keeps the eight most frequent neighbours, ties in alphabetical order', () => {
    const words = ['k', 'j', 'i', 'h', 'g', 'f', 'e', 'd', 'c', 'b'];
    const rows = [...words.map((w) => row(`agree ${w}x`)), row('agree kx')];
    const { after } = searchRows(rows, q('agree'));
    expect(after).toEqual([{ word: 'kx', count: 2 }, ...['bx', 'cx', 'dx', 'ex', 'fx', 'gx', 'hx'].map((word) => ({ word, count: 1 }))]);
  });

  it('shortens long context at a word boundary and marks the cut', () => {
    const filler = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron';
    const [line] = searchRows([row(`${filler} agree ${filler}`)], q('agree')).lines;
    expect(line!.left.startsWith('…')).toBe(true);
    expect(line!.right.endsWith('…')).toBe(true);
    expect(line!.left.length).toBeLessThanOrEqual(61);
    expect(line!.right.length).toBeLessThanOrEqual(61);
    expect(filler.endsWith(line!.left.slice(1))).toBe(true);
    expect(filler.startsWith(line!.right.slice(0, -1))).toBe(true);
    expect(/^…\S/.test(line!.left) && /\S…$/.test(line!.right)).toBe(true);
  });

  it('returns an empty result for no hit and skips a row whose stems do not line up with its text', () => {
    expect(searchRows([row('Nothing here.')], q('agree'))).toEqual({ query: 'agree', total: 0, capped: false, before: [], after: [], lines: [] });
    expect(searchRows([{ text: 'We agree.', stems: ['agre'], title: 'Bad' }], q('agree')).total).toBe(0);
  });
});
