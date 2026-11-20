import type { TranscriptResult } from '@speakingwise/ai';
export function timingEvidence(transcript: TranscriptResult, durationMs: number) {
  const words = transcript.words;
  if (!words || words.length < 3 || words.some((word, i) => !word.word.trim() || !Number.isFinite(word.start) || !Number.isFinite(word.end) || word.start < 0 || word.end <= word.start || word.end*1000 > durationMs+250 || i > 0 && word.start < words[i-1]!.end-0.05)) return null;
  const span = words.at(-1)!.end-words[0]!.start;
  if (span <= 0) return null;
  const pauses = words.slice(1).flatMap((word,i) => word.start-words[i]!.end >= 0.25 ? [{ start: words[i]!.end, end: word.start }] : []);
  return { version: 'stt-timing-estimate-v1', source: 'recognizer_word_timestamps', provider: transcript.provider, wordCount: words.length, spanSeconds: Number(span.toFixed(3)), estimatedWordsPerMinute: Math.round(words.length/span*60), pauses, pronunciation: 'not_assessed', stress: 'not_assessed', intonation: 'not_assessed' };
}
