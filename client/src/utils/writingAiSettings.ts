export type WritingAiSettings = {
  revisionLimit: number;
  scoreLimit: number;
  revisionPrompts: string[];
  revisionTopics: ('grammar' | 'structure' | 'both' | 'custom')[];
  scorePrompt: string;
  feedbackLanguage: 'en-zh' | 'en-vi';
};

export const defaultWritingAiSettings: WritingAiSettings = {
  revisionLimit: 1, scoreLimit: 1, revisionPrompts: ['', '', ''], revisionTopics: ['both', 'both', 'both'], scorePrompt: '', feedbackLanguage: 'en-zh',
};
