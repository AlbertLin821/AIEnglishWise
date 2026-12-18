import type { SpeakWiseResult } from '@speakingwise/shared';

function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replaceAll('’', "'")
      .match(/[a-z]+(?:'[a-z]+)*|[0-9]+/g) ?? []
  );
}

export function matchWords(kind: 1 | 6, reference: string, transcript: string, practice: boolean): SpeakWiseResult {
  const a = words(reference),
    b = words(transcript);
  const base = { version: '3.0' as const, kind };
  if (!a.length || Math.max(a.length, b.length) > 400 || Math.max(reference.length, transcript.length) > 3000)
    return { ...base, status: 'review', reason_zh: '請老師確認參照原文和逐字稿長度。' };
  if (!b.length) return { ...base, status: 'retest', reason_zh: '請確認錄音與逐字稿。' };
  const distance = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)),
  );
  for (let i = 1; i <= a.length; i++) {
    const row = distance[i]!,
      prev = distance[i - 1]!;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + Number(a[i - 1] !== b[j - 1]));
    }
  }
  const errors: NonNullable<SpeakWiseResult['errors']> = [];
  let i = a.length,
    j = b.length;
  while (i || j) {
    const d = distance[i]![j]!;
    if (i && j && d === distance[i - 1]![j - 1]! + Number(a[i - 1] !== b[j - 1])) {
      if (a[i - 1] !== b[j - 1]) errors.push({ op: 'replace', position: i, expected: a[i - 1]!, heard: b[j - 1]! });
      i--;
      j--;
    } else if (i && d === distance[i - 1]![j]! + 1) {
      errors.push({ op: 'omit', position: i, expected: a[i - 1]! });
      i--;
    } else {
      errors.push({ op: 'insert', after: i, heard: b[j - 1]! });
      j--;
    }
  }
  const percent = 100 * Math.max(0, 1 - errors.length / a.length);
  const level = errors.length === 0 ? 0 : percent >= 90 ? 1 : percent >= 70 ? 2 : 3;
  const result: SpeakWiseResult = {
    ...base,
    status: 'matched',
    match_percent: Number(percent.toFixed(2)),
    level,
    reference_words: a.length,
    errors: errors.reverse().map((error) => {
      if (practice || kind !== 6) return error;
      const { expected: _referenceWord, ...visible } = error;
      return visible;
    }),
  };
  if (practice && level === 1)
    result.practice_only = {
      zh: '回聽一次，哪裡和原文不同？',
      en: 'Where does your recording differ from the original?',
      cue: '',
    };
  if (practice && level === 2)
    result.practice_only = {
      zh: '核對第一處差異前後的詞。',
      en: 'Check the words around the first difference.',
      cue: '',
    };
  if (practice && level === 3) {
    const tokens = reference.trim().split(/\s+/);
    const cue = Array.from({ length: Math.ceil(tokens.length / 4) }, (_, index) =>
      tokens.slice(index * 4, index * 4 + 4).join(' '),
    ).join(' / ');
    result.practice_only =
      kind === 1
        ? { zh: '分段讀，再把各段接起來。', en: 'Read in chunks, then join them.', cue }
        : { zh: '分段覆誦，再說出整句。', en: 'Repeat each chunk, then say the whole line.', cue };
  }
  return result;
}
