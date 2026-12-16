export type WritingAiSettings = {
  revisionLimit: number;
  scoreLimit: number;
  revisionPrompts: string[];
  revisionTopics: ('grammar' | 'structure' | 'both' | 'custom')[];
  scorePrompt: string;
  chineseRevisionPrompts?: string[];
  chineseScorePrompt?: string;
  feedbackLanguage: 'en-zh' | 'en-vi' | 'zh-TW' | 'en' | 'vi';
  feedbackLanguagePolicy?: 'teacher' | 'student';
  levelBand?: import('./efl').LevelBand;
  /** Retain the threshold when editing a legacy set. */
  scaffoldThreshold?: number;
};

export const defaultWritingAiSettings: WritingAiSettings = {
  revisionLimit: 1, scoreLimit: 1, revisionPrompts: ['', '', ''], revisionTopics: ['both', 'both', 'both'], scorePrompt: '', feedbackLanguage: 'en-zh', feedbackLanguagePolicy: 'student', levelBand: 'A2',
};

/** Pre/post tests give no advice. The configurable round count still applies to Chinese practice. */
export function withAdviceRounds(settings: WritingAiSettings, practice: boolean): WritingAiSettings {
  const rounds = Number.isInteger(settings.revisionLimit) ? settings.revisionLimit : 1;
  return { ...settings, revisionLimit: practice ? Math.min(3, Math.max(1, rounds)) : 0 };
}
