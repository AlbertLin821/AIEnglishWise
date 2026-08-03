/** Client-side English word/sentence diff for writing research telemetry. */

export type ClientWordDiffStats = {
  changedWordsCount: number;
  addedWordsCount: number;
  deletedWordsCount: number;
  draftWordCount: number;
  revisedWordCount: number;
  wordCountChange: number;
  sentenceCountChange: number;
  revisionDistance: number;
};

function tokenizeWords(input: string): string[] {
  return String(input || '')
    .trim()
    .match(/[A-Za-z]+(?:[-'][A-Za-z]+)*/g) ?? [];
}

function countSentences(input: string): number {
  const text = String(input || '').trim();
  if (!text) return 0;
  const parts = text.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 0 ? parts.length : 1;
}

export function computeClientWordDiff(before: string, after: string): ClientWordDiffStats {
  const a = tokenizeWords(before).slice(0, 2_000);
  const b = tokenizeWords(after).slice(0, 2_000);
  const draftWordCount = a.length;
  const revisedWordCount = b.length;
  const wordCountChange = revisedWordCount - draftWordCount;
  const sentenceCountChange = countSentences(after) - countSentences(before);

  if (a.length === 0 && b.length === 0) {
    return {
      changedWordsCount: 0,
      addedWordsCount: 0,
      deletedWordsCount: 0,
      draftWordCount: 0,
      revisedWordCount: 0,
      wordCountChange: 0,
      sentenceCountChange: 0,
      revisionDistance: 0,
    };
  }

  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = new Array<number>(cols);
  for (let j = 0; j < cols; j += 1) dp[j] = j;

  for (let i = 1; i < rows; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j < cols; j += 1) {
      const temp = dp[j];
      if (a[i - 1].toLowerCase() === b[j - 1].toLowerCase()) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev + 1, dp[j] + 1, dp[j - 1] + 1);
      }
      prev = temp;
    }
  }

  const revisionDistance = dp[b.length];
  const addedWordsCount = Math.max(0, revisedWordCount - draftWordCount);
  const deletedWordsCount = Math.max(0, draftWordCount - revisedWordCount);

  return {
    changedWordsCount: Math.max(revisionDistance, addedWordsCount + deletedWordsCount),
    addedWordsCount,
    deletedWordsCount,
    draftWordCount,
    revisedWordCount,
    wordCountChange,
    sentenceCountChange,
    revisionDistance,
  };
}
