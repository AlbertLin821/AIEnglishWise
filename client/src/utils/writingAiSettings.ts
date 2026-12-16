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
  /** Practice sets: a criterion below this score (1-5) unlocks its scaffold in the next activity. */
  scaffoldThreshold?: number;
};

export const defaultWritingAiSettings: WritingAiSettings = {
  revisionLimit: 1, scoreLimit: 1, revisionPrompts: ['', '', ''], revisionTopics: ['both', 'both', 'both'], scorePrompt: '', feedbackLanguage: 'en-zh', feedbackLanguagePolicy: 'student', scaffoldThreshold: 3,
};

/** Pre/post tests give no AI advice; practice gives 1 to 3 rounds. */
export function withAdviceRounds(settings: WritingAiSettings, practice: boolean): WritingAiSettings {
  const rounds = Number.isInteger(settings.revisionLimit) ? settings.revisionLimit : 1;
  return { ...settings, revisionLimit: practice ? Math.min(3, Math.max(1, rounds)) : 0 };
}
