export type Translate = (zh: string, en: string, vi: string) => string;
export const scaffolds = ['understanding', 'content', 'organization'] as const;
export type Scaffold = (typeof scaffolds)[number];
export type Difficulty = 'guided' | 'standard' | 'challenge';
export type Diagnosis = { priority: Scaffold[]; reasonZh: string; reasonEn: string };
export type Assignment = {
  focus?: Scaffold;
  difficulty?: Difficulty;
  hintKinds?: Scaffold[];
};
type Prompt = { prompt: string; hints: string[] };
export type WritingStep = Prompt & {
  variants?: Array<Prompt & { focus: Scaffold; difficulty: Difficulty }>;
};

export type WritingSequence = { room: string; title: string; steps: WritingStep[] };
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
  focus?: Scaffold;
  difficulty?: Difficulty;
  type?: string;
  level: string;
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
  return focus && difficulty ? difficultyLabel(difficulty, t) + ' · ' + taskLabel(focus, t) : '';
}

export function diagnosisText(diagnosis: Diagnosis, t: Translate) {
  return [
    t('AI 建議優先練習', 'AI practice priority', 'AI đề xuất ưu tiên') +
      ' · ' +
      scaffoldLabel(diagnosis.priority[0]!, t),
    t(diagnosis.reasonZh, diagnosis.reasonEn, diagnosis.reasonEn),
  ].join('\n');
}

// The API stores only the opened texts, with a bitmask over the original button positions.
export function usedHintLabels(e: Assignment & { opened: number; hints?: string[] }, t: Translate) {
  const kinds = e.hintKinds?.filter((_, i) => e.opened & (1 << i));
  return (e.hints ?? []).map((hint, i) => {
    const kind = kinds?.[i];
    return kind ? scaffoldLabel(kind, t) + ' · ' + hint : hint;
  });
}
