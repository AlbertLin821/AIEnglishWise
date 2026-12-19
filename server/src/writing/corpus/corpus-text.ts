/** Pure text helpers for the writing corpus: sentence splitting, tokenizing, word-ending folding, query parsing. */
export const CORPUS_LIMITS = {
  documentChars: 300_000, titleChars: 120, categoryChars: 40, sentenceChars: 600,
  queryChars: 60, queryWords: 5, candidates: 2000, matches: 1000, lines: 50, collocates: 8, context: 60,
} as const;

export type WordToken = { word: string; start: number; end: number };
export type ParsedQuery = { words: string[]; stems: string[] };

const VOWELS = 'aeiou';
/** Words whose ending only looks like an inflection, or whose stripped form would collide with another word. */
const UNCHANGED = new Set(['this', 'thus', 'plus', 'news', 'always', 'perhaps', 'during', 'evening', 'morning',
  'nothing', 'something', 'anything', 'everything', 'series', 'species', 'indeed', 'focus', 'status', 'campus',
  'bonus', 'virus', 'versus', 'analysis', 'basis', 'crisis', 'thesis', 'emphasis']);

function isCons(w: string, i: number): boolean {
  const c = w[i]!;
  if (VOWELS.includes(c)) return false;
  if (c === 'y') return i === 0 || !isCons(w, i - 1);
  return true;
}
function hasVowel(w: string): boolean { for (let i = 0; i < w.length; i++) if (!isCons(w, i)) return true; return false; }
/** Porter's measure: how many vowel-then-consonant runs the word has. */
function measure(w: string): number {
  let m = 0, prevVowel = false;
  for (let i = 0; i < w.length; i++) { const v = !isCons(w, i); if (!v && prevVowel) m++; prevVowel = v; }
  return m;
}
function endsCvc(w: string): boolean {
  const n = w.length;
  return n >= 3 && isCons(w, n - 3) && !isCons(w, n - 2) && isCons(w, n - 1) && !'wxy'.includes(w[n - 1]!);
}
function endsDouble(w: string): boolean { const n = w.length; return n >= 2 && w[n - 1] === w[n - 2] && isCons(w, n - 1); }
const yOrI = (base: string) => base + (hasVowel(base) ? 'i' : 'y');

// Stems are stored when a text is saved and compared with stems computed from the query at search time,
// so any change to these rules needs every corpus text re-saved or re-indexed.
/** Folds inflections only (plural, -s, -ed, -ing, final y, silent e). Derived words such as apology stay apart. */
export function normalizeWord(input: string): string {
  let w = input.toLowerCase().replace(/’/g, "'").replace(/'s?$/, '');
  if (w.length <= 2 || UNCHANGED.has(w)) return w;
  if (w.length > 3) {
    if (w.endsWith('sses')) w = w.slice(0, -2);
    else if (w.endsWith('ies')) w = w.length <= 4 ? w.slice(0, -1) : yOrI(w.slice(0, -3));
    else if (w.endsWith('oes')) w = w.slice(0, -2);
    else if (w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (UNCHANGED.has(w)) return w;
    if (w.endsWith('ied')) w = w.length <= 4 ? w.slice(0, -1) : yOrI(w.slice(0, -3));
    else if (w.endsWith('eed')) { if (measure(w.slice(0, -3)) > 0) w = w.slice(0, -1); }
    else {
      const stem = w.endsWith('ed') ? w.slice(0, -2) : w.endsWith('ing') ? w.slice(0, -3) : null;
      if (stem !== null && hasVowel(stem)) {
        w = stem;
        if (w.length === 2) { if (isCons(w, 1)) w += 'e'; }
        else if (/(at|bl|iz)$/.test(w)) w += 'e';
        else if (endsDouble(w) && !/[lsz]$/.test(w) && w.length > 3) w = w.slice(0, -1);
        else if (measure(w) === 1 && endsCvc(w)) w += 'e';
      }
    }
  }
  if (w.length > 2 && w.endsWith('y') && hasVowel(w.slice(0, -1))) w = w.slice(0, -1) + 'i';
  if (w.length > 3 && w.endsWith('e')) {
    const stem = w.slice(0, -1);
    const m = measure(stem);
    if (m > 1 || (m === 1 && !endsCvc(stem))) w = stem;
  }
  return w;
}

export function tokenizeWords(sentence: string): WordToken[] {
  const tokens: WordToken[] = [];
  for (const m of sentence.matchAll(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)) {
    tokens.push({ word: m[0].toLowerCase().replace(/’/g, "'"), start: m.index!, end: m.index! + m[0].length });
  }
  return tokens;
}

export function stemsOf(sentence: string): string[] {
  return tokenizeWords(sentence).map((t) => normalizeWord(t.word));
}

const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'no', 'vs', 'etc', 'e.g', 'i.e', 'fig', 'p', 'pp']);

function splitLine(line: string): string[] {
  const parts: string[] = [];
  const boundary = /[.!?]+["”’)]*\s+(?=[A-Z0-9"“(])/g;
  let from = 0;
  for (const m of line.matchAll(boundary)) {
    const end = m.index! + m[0].length;
    const before = line.slice(from, m.index!);
    const lastWord = /([A-Za-z](?:[A-Za-z.]*[A-Za-z])?)$/.exec(before)?.[1]?.toLowerCase();
    if (m[0].startsWith('.') && !/^[.!?]{2,}/.test(m[0]) && lastWord && ABBREVIATIONS.has(lastWord)) continue;
    parts.push(line.slice(from, end));
    from = end;
  }
  parts.push(line.slice(from));
  return parts;
}

function capLength(piece: string): string[] {
  const out: string[] = [];
  let rest = piece;
  while (rest.length > CORPUS_LIMITS.sentenceChars) {
    const window = rest.slice(0, CORPUS_LIMITS.sentenceChars + 1);
    const cut = window.lastIndexOf(' ');
    if (cut <= 0) { out.push(rest.slice(0, CORPUS_LIMITS.sentenceChars)); rest = rest.slice(CORPUS_LIMITS.sentenceChars); }
    else { out.push(rest.slice(0, cut)); rest = rest.slice(cut + 1); }
    rest = rest.trimStart();
  }
  out.push(rest);
  return out;
}

export function splitSentences(text: string): string[] {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  const result: string[] = [];
  for (const line of clean.split('\n')) {
    for (const part of splitLine(line)) {
      const piece = part.trim();
      if (piece && tokenizeWords(piece).length > 0) result.push(...capLength(piece));
    }
  }
  return result;
}

export function parseCorpusQuery(raw: string): ParsedQuery | null {
  const q = raw.trim().replace(/\s+/g, ' ');
  if (q.length === 0 || q.length > CORPUS_LIMITS.queryChars) return null;
  if (!/^[A-Za-z'’\- ]+$/.test(q)) return null;
  const words = tokenizeWords(q).map((t) => t.word);
  if (words.length === 0 || words.length > CORPUS_LIMITS.queryWords) return null;
  return { words, stems: words.map(normalizeWord) };
}
