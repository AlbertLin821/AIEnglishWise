const repeatInstruction = 'Listen to the recording and repeat what you hear.';

/** Repeat targets and grading references stay on the server, including in saved session state. */
export function studentTask<T extends { taskType: string; prompt: string; content: unknown }>(task: T) {
  const { teacherReference: _reference, aiSettings: _settings, learningMaterial: _material, ...visible } = task as T & { teacherReference?: unknown; aiSettings?: unknown; learningMaterial?: unknown };
  if (task.taskType === 'IELTS_PART_3') {
    const content = task.content as { question?: string; topic?: string; questions?: Array<{text?: string}>; notesEnabled?: boolean } | null;
    return { ...visible, content: { question: content?.question || content?.questions?.[0]?.text || task.prompt, topic: content?.topic, notesEnabled: content?.notesEnabled } };
  }
  if (task.taskType !== 'LISTEN_AND_REPEAT') return visible;
  const content = task.content as { totalSentences?: number; sentences?: Array<{ index: number; answerSec?: number }>; audio?: Array<{ index: number; url: string; durationSeconds?: number }> } | null;
  const sentences = (content?.sentences ?? []).map(sentence => ({ index: sentence.index, text: repeatInstruction, answerSec: sentence.answerSec, pending: !content?.audio?.some(audio => audio.index === sentence.index - 1 && audio.url) }));
  return { ...visible, prompt: repeatInstruction, content: { instruction: repeatInstruction, sentences, totalSentences: Math.max(content?.totalSentences ?? 0, ...sentences.map(sentence => sentence.index), 0), audio: content?.audio?.map(audio => ({ index: audio.index, url: audio.url, durationSeconds: audio.durationSeconds })) ?? [], completeness: sentences.some(sentence => !sentence.pending) ? 'partial' : 'pending' } };
}

export function studentUnit<T extends { prompt: string }>(taskType: string, unit: T): T {
  return taskType === 'LISTEN_AND_REPEAT' ? { ...unit, prompt: repeatInstruction } : unit;
}

export function taskAssetUrls(content: unknown): string[] {
  const value = content as { imageUrl?: string; audio?: Array<{ url?: string; segments?: Array<{ url?: string }> }> } | null;
  return [value?.imageUrl, ...(value?.audio ?? []).flatMap(audio => [audio.url, ...(audio.segments ?? []).map(segment => segment.url)])].filter((url): url is string => Boolean(url));
}
