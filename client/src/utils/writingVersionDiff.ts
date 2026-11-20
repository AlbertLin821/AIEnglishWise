export type DiffLevel = 'word' | 'sentence' | 'paragraph';
export type DiffPart = { kind: 'same' | 'added' | 'removed'; text: string };
const tokenize = (text: string, level: DiffLevel): string[] => level === 'paragraph' ? text.split(/(\n[\t ]*\n)/).filter(Boolean)
  : level === 'sentence' ? (text.match(/[^.!?。！？\n]+(?:[.!?。！？]+[\t ]*)?|\n|[.!?。！？]+/gu) ?? [])
  : (text.match(/[\p{Script=Han}]|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*|\s+|[^\p{L}\p{N}\s]/gu) ?? []);
const isWord = (text: string) => /[\p{L}\p{N}]/u.test(text);

export function writingVersionDiff(before: string, after: string, level: DiffLevel = 'word') {
  const a = tokenize(before, level), b = tokenize(after, level);
  if (a.length * b.length > 1000000 || a.length + b.length > 12000) return null;
  const width = b.length + 1, matrix = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) matrix[i * width + j] = a[i] === b[j] ? matrix[(i + 1) * width + j + 1] + 1 : Math.max(matrix[(i + 1) * width + j], matrix[i * width + j + 1]);
  const parts: DiffPart[] = [];
  function append(kind: DiffPart['kind'], text: string) { const last = parts.at(-1); if (last?.kind === kind) last.text += text; else parts.push({ kind, text }); }
  let i = 0, j = 0, added = 0, removed = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { append('same', a[i++]); j++; }
    else if (j < b.length && (i === a.length || matrix[i * width + j + 1] > matrix[(i + 1) * width + j])) { const token = b[j++]; append('added', token); if (isWord(token)) added++; }
    else { const token = a[i++]; append('removed', token); if (isWord(token)) removed++; }
  }
  const denominator = a.filter(isWord).length + b.filter(isWord).length;
  return { parts, added, removed, ratio: denominator ? Math.round((added + removed) / denominator * 1000) / 10 : 0 };
}

export function paragraphMoves(before: string, after: string) {
  const paragraphs = (text: string) => text.split(/\n[\t ]*\n/).map(value => value.trim()).filter(Boolean);
  const a = paragraphs(before), b = paragraphs(after), positions = new Map<string, { indexes: number[]; used: number }>();
  b.forEach((text, index) => { const entry = positions.get(text) ?? { indexes: [], used: 0 }; entry.indexes.push(index + 1); positions.set(text, entry); });
  const pairs = a.flatMap((text, from) => { const entry = positions.get(text); return !entry || entry.used >= entry.indexes.length ? [] : [{ from: from + 1, to: entry.indexes[entry.used++], text }]; });
  const maximumBefore: number[] = [], minimumAfter: number[] = [];
  pairs.forEach((_pair, index) => { maximumBefore[index] = index ? Math.max(maximumBefore[index - 1], pairs[index - 1].to) : -1; });
  for (let index = pairs.length - 1; index >= 0; index--) minimumAfter[index] = index + 1 < pairs.length ? Math.min(minimumAfter[index + 1], pairs[index + 1].to) : Infinity;
  return pairs.filter((pair, index) => pair.from !== pair.to && (pair.to < maximumBefore[index] || pair.to > minimumAfter[index]));
}
