export type Translate = (zh: string, en: string, vi: string) => string;
export const scaffolds = [
  'taskCompletion',
  'coherenceCohesion',
  'lexicalResource',
  'grammaticalRangeAccuracy',
] as const;
export const legacyScaffolds = ['understanding', 'content', 'organization'] as const;
export type WritingScaffold = (typeof scaffolds)[number];
export type LegacyScaffold = (typeof legacyScaffolds)[number];
export type Scaffold = WritingScaffold | LegacyScaffold;
export type Difficulty = 'guided' | 'standard' | 'challenge';
export type Diagnosis = {
  priority: Scaffold[];
  reasonZh: string;
  reasonEn: string;
  threshold?: number;
  unscored?: boolean;
};
export type Assignment = {
  focus?: Scaffold;
  difficulty?: Difficulty;
  hintKinds?: Scaffold[];
};
type Prompt = { prompt: string; hints: string[] };
export type WritingVariant = Prompt & { focus: Scaffold; difficulty: Difficulty };
export type WritingStep = Prompt & { variants?: WritingVariant[] };

export function editorHints(initial?: WritingStep | WritingVariant) {
  const hints = initial?.hints ?? [];
  // A position in an older activity never implies a match to a new criterion.
  const current = hints.length === scaffolds.length;
  const typed = initial && ('focus' in initial || initial.variants !== undefined);
  return {
    editable: scaffolds.map((_, i) => (current ? hints[i]! : '')),
    reference: current
      ? []
      : hints.map((text, i) => ({ text, kind: typed ? legacyScaffolds[i] : undefined })),
  };
}

export function validPracticeHints(hints: unknown): hints is string[] {
  return (
    Array.isArray(hints) &&
    hints.length === scaffolds.length &&
    scaffolds.every(
      (_, i) =>
        typeof hints[i] === 'string' && hints[i].trim().length > 0 && hints[i].length <= 1000,
    )
  );
}

export type WritingSequence = {
  room: string;
  title: string;
  threshold?: number;
  steps: WritingStep[];
};
export type WritingStage = 'pre' | 'practice' | 'post';
export type GeneratedPrompt = {
  content: string;
  hints?: string[];
  model: string;
  promptVersion: string;
};
export type GeneratePrompt = (args: {
  room: string;
  stage: WritingStage;
  focus?: WritingScaffold;
  difficulty?: Difficulty;
  type?: string;
  level: string;
  hintLevel?: string;
  keywords: string;
  file?: File;
  signal: AbortSignal;
}) => Promise<GeneratedPrompt>;

export async function readPromptText(file: File) {
  if (!/\.txt$/i.test(file.name)) throw new Error('notText');
  if (file.size > 16_000) throw new Error('promptLength');
  const bytes = await file.arrayBuffer();
  const text = new TextDecoder('utf-8', { fatal: true })
    .decode(bytes)
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!text || text.includes('\0')) throw new Error('invalidText');
  if (text.length > 3000) throw new Error('promptLength');
  return text;
}

export function scaffoldLabel(key: Scaffold, t: Translate) {
  switch (key) {
    case 'taskCompletion':
      return t('任務完成', 'Task completion', 'Hoàn thành yêu cầu');
    case 'coherenceCohesion':
      return t('連貫與銜接', 'Coherence and cohesion', 'Mạch lạc và liên kết');
    case 'lexicalResource':
      return t('詞彙', 'Vocabulary', 'Từ vựng');
    case 'grammaticalRangeAccuracy':
      return t('文法', 'Grammar', 'Ngữ pháp');
    case 'understanding':
      return t('理解題目', 'Understand the prompt', 'Hiểu đề bài');
    case 'content':
      return t('內容整理', 'Develop ideas', 'Phát triển ý');
    case 'organization':
      return t('組織寫作', 'Organize the writing', 'Sắp xếp bài viết');
  }
}

export function taskLabel(key: Scaffold, t: Translate) {
  switch (key) {
    case 'taskCompletion':
      return t('回應題目要求', 'Address the prompt', 'Đáp ứng yêu cầu đề bài');
    case 'coherenceCohesion':
      return t('組織與連接想法', 'Organize and link ideas', 'Sắp xếp và liên kết ý');
    case 'lexicalResource':
      return t('精確用字', 'Choose precise words', 'Chọn từ chính xác');
    case 'grammaticalRangeAccuracy':
      return t('句型與文法', 'Sentence structure and grammar', 'Cấu trúc câu và ngữ pháp');
    case 'understanding':
      return t('題意回應', 'Targeted response', 'Trả lời đúng yêu cầu');
    case 'content':
      return t('內容擴寫', 'Elaboration', 'Mở rộng ý');
    case 'organization':
      return t('段落組織', 'Paragraph structure', 'Bố cục đoạn văn');
  }
}

export function difficultyLabel(key: Difficulty, t: Translate) {
  switch (key) {
    case 'guided':
      return t('基礎', 'Guided', 'Cơ bản');
    case 'standard':
      return t('標準', 'Standard', 'Tiêu chuẩn');
    case 'challenge':
      return t('進階', 'Challenge', 'Nâng cao');
  }
}

export function taskDescription({ focus, difficulty }: Assignment, t: Translate) {
  if (!difficulty) return '';
  return difficultyLabel(difficulty, t) + (focus ? ' · ' + taskLabel(focus, t) : '');
}

export function diagnosisText(diagnosis: Diagnosis, t: Translate) {
  const { priority, reasonZh, reasonEn } = diagnosis;
  const first = priority[0];
  let title: string;
  if (!first) {
    title = diagnosis.unscored
      ? t('已評分項目均達標', 'All scored criteria met the target', 'Các tiêu chí đã chấm đều đạt')
      : t('四項皆已達標', 'All four criteria met', 'Đã đạt cả bốn tiêu chí');
  } else if (legacyScaffolds.some((key) => key === first)) {
    title =
      t('AI 建議優先練習', 'AI practice priority', 'AI đề xuất ưu tiên') +
      ' · ' +
      scaffoldLabel(first, t);
  } else {
    title =
      t('未達標項目', 'Criteria to work on', 'Tiêu chí chưa đạt') +
      ' · ' +
      priority.map((key) => scaffoldLabel(key, t)).join(t('、', ', ', ', '));
  }
  if (diagnosis.threshold !== undefined) {
    title += ' · ' + t('達標門檻', 'Target', 'Ngưỡng đạt') + ' ' + diagnosis.threshold + '/5';
  }
  return first ? [title, t(reasonZh, reasonEn, reasonEn)].filter(Boolean).join('\n') : title;
}

// The API stores only the opened texts, with a bitmask over the original button positions.
export function usedHintLabels(e: Assignment & { opened: number; hints?: string[] }, t: Translate) {
  const kinds = e.hintKinds?.filter((_, i) => e.opened & (1 << i));
  return (e.hints ?? []).map((hint, i) => {
    const kind = kinds?.[i];
    return kind ? scaffoldLabel(kind, t) + ' · ' + hint : hint;
  });
}
