// Mirrors the limits and query rules of server/src/writing/corpus/corpus-text.ts.
export const CORPUS_LIMITS = { documentChars: 300_000, titleChars: 120, categoryChars: 40, queryChars: 60, queryWords: 5 } as const;

export type Collocate = { word: string; count: number };
export type CorpusLine = { left: string; match: string; right: string; title: string };
export type CorpusSearchResult = { query: string; total: number; capped: boolean; before: Collocate[]; after: Collocate[]; lines: CorpusLine[] };
export type CorpusDocumentSummary = { id: number; title: string; category: string; wordCount: number; sentenceCount: number; updatedAt: string };

const QUERY_CHARS = /^[A-Za-z'’\- ]+$/;
const QUERY_WORD = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;

function countWords(text: string): number {
  return text.match(QUERY_WORD)?.length ?? 0;
}

/** Same rules as the server's parseCorpusQuery; returns the tidied query or null when it is not searchable. */
export function cleanCorpusQuery(raw: string): string | null {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text || text.length > CORPUS_LIMITS.queryChars || !QUERY_CHARS.test(text)) return null;
  const words = countWords(text);
  if (words === 0 || words > CORPUS_LIMITS.queryWords) return null;
  return text;
}

/** The query that results from clicking a neighbour word, or null when it would pass five words. */
export function collocateQuery(query: string, word: string, side: 'before' | 'after'): string | null {
  if (countWords(query) + countWords(word) > CORPUS_LIMITS.queryWords) return null;
  return side === 'before' ? `${word} ${query}` : `${query} ${word}`;
}

export type CorpusPanelState =
  | { status: 'idle' } | { status: 'loading'; query: string } | { status: 'invalid' }
  | { status: 'error'; query: string } | { status: 'unavailable' } | { status: 'done'; result: CorpusSearchResult };

export type CorpusLabels = {
  title: string; placeholder: string; search: string; close: string; before: string; after: string;
  collocates: string; examples: (shown: number, total: number, capped: boolean) => string; empty: string; invalid: string;
  error: string; retry: string; loading: string; idle: string; noNeighbours: string; unavailable: string;
};
