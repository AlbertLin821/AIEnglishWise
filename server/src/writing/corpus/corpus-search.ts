/** Pure lookup arithmetic for the writing corpus: hit counting, neighbour words, centred example lines. */
import { CORPUS_LIMITS, tokenizeWords, type ParsedQuery } from './corpus-text';

export type SentenceRow = { text: string; stems: string[]; title: string };
export type Collocate = { word: string; count: number };
export type CorpusLine = { left: string; match: string; right: string; title: string };
export type CorpusSearchResult = {
  query: string; total: number; capped: boolean; before: Collocate[]; after: Collocate[]; lines: CorpusLine[];
};

const ELLIPSIS = '…';

function clipLeft(text: string): string {
  const s = text.trim();
  if (s.length <= CORPUS_LIMITS.context) return s;
  const start = s.length - CORPUS_LIMITS.context;
  let piece = s.slice(start);
  if (!/\s/.test(s[start - 1]!) && !/^\s/.test(piece)) {
    const space = piece.search(/\s/);
    if (space >= 0) piece = piece.slice(space);
  }
  return ELLIPSIS + piece.trim();
}

function clipRight(text: string): string {
  const s = text.trim();
  if (s.length <= CORPUS_LIMITS.context) return s;
  let piece = s.slice(0, CORPUS_LIMITS.context);
  if (!/\s/.test(s[CORPUS_LIMITS.context]!) && !/\s$/.test(piece)) {
    const space = piece.search(/\s\S*$/);
    if (space >= 0) piece = piece.slice(0, space);
  }
  return piece.trim() + ELLIPSIS;
}

function top(counts: Map<string, number>): Collocate[] {
  return [...counts.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0))
    .slice(0, CORPUS_LIMITS.collocates);
}

export function searchRows(rows: SentenceRow[], query: ParsedQuery, opts: { truncated?: boolean } = {}): CorpusSearchResult {
  const need = query.stems;
  const before = new Map<string, number>();
  const after = new Map<string, number>();
  const lines: CorpusLine[] = [];
  let total = 0;
  let capped = opts.truncated === true;

  outer: for (const row of rows) {
    const tokens = tokenizeWords(row.text);
    if (tokens.length !== row.stems.length) continue;
    for (let i = 0; i + need.length <= row.stems.length; i++) {
      let ok = true;
      for (let k = 0; k < need.length; k++) if (row.stems[i + k] !== need[k]) { ok = false; break; }
      if (!ok) continue;
      if (total >= CORPUS_LIMITS.matches) { capped = true; break outer; }
      total++;
      const first = tokens[i]!;
      const last = tokens[i + need.length - 1]!;
      const prev = tokens[i - 1];
      const next = tokens[i + need.length];
      if (prev) before.set(prev.word, (before.get(prev.word) ?? 0) + 1);
      if (next) after.set(next.word, (after.get(next.word) ?? 0) + 1);
      if (lines.length < CORPUS_LIMITS.lines) {
        lines.push({
          left: clipLeft(row.text.slice(0, first.start)),
          match: row.text.slice(first.start, last.end),
          right: clipRight(row.text.slice(last.end)),
          title: row.title,
        });
      }
      i += need.length - 1;
    }
  }
  return { query: query.words.join(' '), total, capped, before: top(before), after: top(after), lines };
}
