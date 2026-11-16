import { BadRequestException } from '@nestjs/common';

export type WritingAiSettings = {
  revisionLimit: number;
  scoreLimit: number;
  revisionPrompts: string[];
  revisionTopics: ('grammar' | 'structure' | 'both' | 'custom')[];
  scorePrompt: string;
  feedbackLanguage: 'en-zh' | 'en-vi';
};

export const DEFAULT_AI_SETTINGS: WritingAiSettings = {
  revisionLimit: 1,
  revisionPrompts: ['', '', ''],
  revisionTopics: ['both', 'both', 'both'],
  scoreLimit: 1,
  scorePrompt: '',
  feedbackLanguage: 'en-zh',
};

export function parseAiSettings(value: unknown): WritingAiSettings {
  if (value == null) return { ...DEFAULT_AI_SETTINGS, revisionPrompts: ['', '', ''], revisionTopics: ['both', 'both', 'both'] };
  const settings = value as WritingAiSettings;
  if (typeof value !== 'object' || Array.isArray(value) ||
      !Number.isInteger(settings.revisionLimit) || settings.revisionLimit < 1 || settings.revisionLimit > 99 ||
      !Number.isInteger(settings.scoreLimit ?? 1) || (settings.scoreLimit ?? 1) < 1 || (settings.scoreLimit ?? 1) > 99 ||
      !['en-zh', 'en-vi'].includes(settings.feedbackLanguage) ||
      !Array.isArray(settings.revisionPrompts) || settings.revisionPrompts.length < 1 || settings.revisionPrompts.length > 99 ||
      settings.revisionPrompts.some((text) => typeof text !== 'string' || text.length > 12000) ||
      (settings.revisionTopics != null && (!Array.isArray(settings.revisionTopics) || settings.revisionTopics.length < 1 || settings.revisionTopics.length > 99 ||
        settings.revisionTopics.some((topic) => !['grammar', 'structure', 'both', 'custom'].includes(topic)))) ||
      typeof settings.scorePrompt !== 'string' || settings.scorePrompt.length > 12000) {
    throw new BadRequestException('AI 設定格式錯誤：建議與評分次數須為 1～99，每份 prompt 最多 12000 字。');
  }
  return {
    revisionLimit: settings.revisionLimit,
    scoreLimit: settings.scoreLimit ?? 1,
    revisionPrompts: Array.from({ length: Math.max(settings.revisionLimit, 3) }, (_, index) => settings.revisionPrompts[index]?.trim() ?? ''),
    revisionTopics: Array.from({ length: Math.max(settings.revisionLimit, 3) }, (_, index) =>
      settings.revisionTopics?.[index] ?? (settings.revisionPrompts[index]?.trim() ? 'custom' : 'both')),
    scorePrompt: settings.scorePrompt.trim(),
    feedbackLanguage: settings.feedbackLanguage,
  };
}

export function feedbackLanguageRule(language: WritingAiSettings['feedbackLanguage']): string {
  return language === 'en-vi'
    ? 'Every feedback section and assessment explanation MUST contain English followed by Vietnamese. Use EN: and VI: labels. Do not output Chinese. Keep English student quotations and corrected English examples in English.'
    : 'Every feedback section and assessment explanation MUST contain English followed by Taiwan Traditional Chinese. Use EN: and ZH: labels.';
}

// Replace language directives in the built-in templates, before inserting teacher/student text.
export function localizeBuiltInPrompt(prompt: string, language: WritingAiSettings['feedbackLanguage']): string {
  prompt = prompt.replace(/^Do not use labels such as.*$/gm, '');
  if (language !== 'en-vi') return prompt;
  return prompt
    .replace(/Taiwan-standard Traditional Chinese|Taiwan Traditional Chinese|Traditional Chinese/g, 'Vietnamese')
    .replace(/^.*(?:Simplified Chinese|Mainland Chinese|Taiwan common terms).*$/gm, '')
    .replace(/\[[^\]\n]*[\u3400-\u9fff][^\]\n]*\]/g, '[Provide the corresponding explanation in Vietnamese.]');
}

export function hasCompleteVietnameseAssessment(text: string): boolean {
  const blocks = text.match(/^EN:\s*([\s\S]+?)\nVI:\s*([\s\S]+)$/i);
  if (!blocks || (text.match(/(?:^|\n)(?:EN|VI):/g) ?? []).length !== 2) return false;
  // Catch partial translations; semantic translation quality still needs human review.
  return blocks[2].trim().length >= blocks[1].trim().length * 0.5 && text.length <= 24000;
}
