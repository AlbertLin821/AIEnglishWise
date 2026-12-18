import { BadRequestException } from '@nestjs/common';

export type WritingAiSettings = {
  levelBand?: string;
  revisionLimit: number;
  scoreLimit: number;
  revisionPrompts: string[];
  revisionTopics: ('grammar' | 'structure' | 'both' | 'custom')[];
  scorePrompt: string;
  chineseRevisionPrompts?: string[];
  chineseScorePrompt?: string;
  feedbackLanguage: 'en-zh' | 'en-vi' | 'zh-TW' | 'en' | 'vi';
  feedbackLanguagePolicy?: 'teacher' | 'student';
  /** Practice sets: a criterion scoring below this (0-5) unlocks its scaffold in the next activity. */
  scaffoldThreshold?: number;
  /** Practice sets: false hides the corpus lookup. A missing value means on. */
  corpusEnabled?: boolean;
};

export const DEFAULT_AI_SETTINGS: WritingAiSettings = {
  levelBand: 'A2',
  revisionLimit: 1,
  revisionPrompts: ['', '', ''],
  revisionTopics: ['both', 'both', 'both'],
  scoreLimit: 1,
  scorePrompt: '',
  feedbackLanguage: 'en-zh',
  feedbackLanguagePolicy: 'student',
  scaffoldThreshold: 4,
  corpusEnabled: true,
};

export function parseAiSettings(value: unknown): WritingAiSettings {
  if (value == null) return { ...DEFAULT_AI_SETTINGS, revisionPrompts: ['', '', ''], revisionTopics: ['both', 'both', 'both'] };
  const settings = value as WritingAiSettings;
  if (typeof value !== 'object' || Array.isArray(value) ||
      !Number.isInteger(settings.revisionLimit) || settings.revisionLimit < 0 || settings.revisionLimit > 99 ||
      !Number.isInteger(settings.scoreLimit ?? 1) || (settings.scoreLimit ?? 1) < 1 || (settings.scoreLimit ?? 1) > 99 ||
      !['en-zh', 'en-vi', 'zh-TW', 'en', 'vi'].includes(settings.feedbackLanguage) ||
      (settings.feedbackLanguagePolicy !== undefined && !['teacher', 'student'].includes(settings.feedbackLanguagePolicy)) ||
      !Array.isArray(settings.revisionPrompts) || settings.revisionPrompts.length < 1 || settings.revisionPrompts.length > 99 ||
      settings.revisionPrompts.some((text) => typeof text !== 'string' || text.length > 12000) ||
      (settings.revisionTopics != null && (!Array.isArray(settings.revisionTopics) || settings.revisionTopics.length < 1 || settings.revisionTopics.length > 99 ||
        settings.revisionTopics.some((topic) => !['grammar', 'structure', 'both', 'custom'].includes(topic)))) ||
      (settings.chineseRevisionPrompts !== undefined && (!Array.isArray(settings.chineseRevisionPrompts) || settings.chineseRevisionPrompts.length > 99 || settings.chineseRevisionPrompts.some(text => typeof text !== 'string' || text.length > 12000))) ||
      (settings.chineseScorePrompt !== undefined && (typeof settings.chineseScorePrompt !== 'string' || settings.chineseScorePrompt.length > 12000)) ||
      (settings.scaffoldThreshold !== undefined && (typeof settings.scaffoldThreshold !== 'number' || !Number.isInteger(settings.scaffoldThreshold) || settings.scaffoldThreshold < 1 || settings.scaffoldThreshold > 5)) ||
      (settings.corpusEnabled !== undefined && typeof settings.corpusEnabled !== 'boolean') ||
      typeof settings.scorePrompt !== 'string' || settings.scorePrompt.length > 12000) {
    throw new BadRequestException('AI 設定格式錯誤：請確認整卷建議次數與評分設定，每份 prompt 最多 12000 字。');
  }
  return {
    revisionLimit: Math.min(3, settings.revisionLimit),
    scoreLimit: 1,
    revisionPrompts: Array.from({ length: 3 }, (_, index) => settings.revisionPrompts[index]?.trim() ?? ''),
    revisionTopics: Array.from({ length: 3 }, (_, index) =>
      settings.revisionTopics?.[index] ?? (settings.revisionPrompts[index]?.trim() ? 'custom' : 'both')),
    scorePrompt: settings.scorePrompt.trim(),
    chineseRevisionPrompts: Array.from({ length: 3 }, (_, index) => settings.chineseRevisionPrompts?.[index]?.trim() ?? ''),
    chineseScorePrompt: settings.chineseScorePrompt?.trim() ?? '',
    feedbackLanguage: settings.feedbackLanguage,
    feedbackLanguagePolicy: settings.feedbackLanguagePolicy ?? 'teacher',
    scaffoldThreshold: settings.scaffoldThreshold ?? 4,
    corpusEnabled: settings.corpusEnabled !== false,
    levelBand: typeof settings.levelBand === 'string' && /^[ABC][12]$/.test(settings.levelBand) ? settings.levelBand : 'A2',
  };
}

/** Pre/post tests give no AI advice; practice gives 0 to 2 rounds per question, as the teacher sets. */
export function adviceLimitFor(kind: string | null | undefined, settings: Pick<WritingAiSettings, 'revisionLimit'>): number {
  return kind === 'practice' ? Math.min(2, Math.max(0, settings.revisionLimit)) : 0;
}

export function resolveRunAiSettings(value: unknown, studentPreference: string | undefined): WritingAiSettings {
  const settings = parseAiSettings(value);
  if (settings.feedbackLanguagePolicy !== 'student') return settings;
  return { ...settings, feedbackLanguage: ['en-zh', 'en-vi', 'zh-TW', 'en', 'vi'].includes(studentPreference ?? '')
    ? studentPreference as WritingAiSettings['feedbackLanguage'] : DEFAULT_AI_SETTINGS.feedbackLanguage };
}

export function feedbackLanguageRule(language: WritingAiSettings['feedbackLanguage']): string {
  const single = language === 'zh-TW' ? ['ZH', 'Taiwan Traditional Chinese'] : language === 'en' ? ['EN', 'English'] : language === 'vi' ? ['VI', 'Vietnamese'] : null;
  if (single) return `Final language contract: write ALL feedback explanations in ${single[1]} only. Start the complete feedback with one ${single[0]}: block. Do not add another language block or repeat a translation. This overrides earlier bilingual template instructions. Preserve English student quotations, target words and corrected English examples in English. JSON keys and numeric score labels remain unchanged.`;
  return language === 'en-vi'
    ? 'Every feedback section and assessment explanation MUST contain English followed by Vietnamese. Use EN: and VI: labels. Do not output Chinese. Keep English student quotations and corrected English examples in English.'
    : 'Every feedback section and assessment explanation MUST contain English followed by Taiwan Traditional Chinese. Use EN: and ZH: labels.';
}

// Replace language directives in the built-in templates, before inserting teacher/student text.
export function localizeBuiltInPrompt(prompt: string, language: WritingAiSettings['feedbackLanguage']): string {
  prompt = prompt.replace(/^Do not use labels such as.*$/gm, '');
  if (language === 'en-zh' || language === 'zh-TW') return prompt;
  const target = language === 'en' ? 'English' : 'Vietnamese';
  return prompt
    .replace(/Taiwan-standard Traditional Chinese|Taiwan Traditional Chinese|Traditional Chinese/g, target)
    .replace(/^.*(?:Simplified Chinese|Mainland Chinese|Taiwan common terms).*$/gm, '')
    .replace(/\[[^\]\n]*[\u3400-\u9fff][^\]\n]*\]/g, `[Provide the corresponding explanation in ${target}.]`);
}

export function hasSingleLanguageFeedback(text: string, language: WritingAiSettings['feedbackLanguage']): boolean {
  const label = language === 'zh-TW' ? 'ZH' : language === 'en' ? 'EN' : language === 'vi' ? 'VI' : null;
  if (!label || text.length > 24000) return false;
  const blocks = [...text.matchAll(/(?:^|\n)\s*(EN|ZH|VI):/g)];
  if (blocks.length !== 1 || blocks[0][1] !== label || !new RegExp(`^\\s*${label}:\\s*\\S`).test(text)) return false;
  const body = text.slice(text.indexOf(':') + 1).trim();
  if (language === 'zh-TW') return /[\u3400-\u9fff]/.test(body);
  if (/[\u3400-\u9fff]/.test(body)) return false;
  return language === 'en' || /[\u0100-\u01ff\u1ea0-\u1eff]/.test(body);
}

export function hasCompleteVietnameseAssessment(text: string): boolean {
  const blocks = text.match(/^EN:\s*([\s\S]+?)\nVI:\s*([\s\S]+)$/i);
  if (!blocks || (text.match(/(?:^|\n)(?:EN|VI):/g) ?? []).length !== 2) return false;
  // Catch partial translations; semantic translation quality still needs human review.
  return blocks[2].trim().length >= blocks[1].trim().length * 0.5 && text.length <= 24000;
}
