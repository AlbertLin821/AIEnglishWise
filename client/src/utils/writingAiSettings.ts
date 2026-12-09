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
};

export const defaultWritingAiSettings: WritingAiSettings = {
  revisionLimit: 1, scoreLimit: 1, revisionPrompts: ['', '', ''], revisionTopics: ['both', 'both', 'both'], scorePrompt: '', feedbackLanguage: 'en-zh', feedbackLanguagePolicy: 'student',
};
