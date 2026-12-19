import { adviceLimitFor, parseAiSettings, DEFAULT_AI_SETTINGS, hasCompleteVietnameseAssessment, feedbackLanguageRule, hasSingleLanguageFeedback } from './ai-settings';
import { buildPracticeRevisionPrompt } from '../scoring/writing-prompts';

describe('activity AI settings', () => {
  it('keeps Chinese instructions separate from English settings and validates their size', () => {
    const value = { ...DEFAULT_AI_SETTINGS, revisionPrompts: ['English advice'], scorePrompt: 'English rubric', chineseRevisionPrompts: ['中文建議'], chineseScorePrompt: '中文評分重點' };
    const parsed = parseAiSettings(value);
    expect(parsed.revisionPrompts[0]).toBe('English advice');
    expect(parsed.chineseRevisionPrompts?.[0]).toBe('中文建議');
    expect(parsed.scorePrompt).toBe('English rubric');
    expect(parsed.chineseScorePrompt).toBe('中文評分重點');
    expect(() => parseAiSettings({ ...value, chineseScorePrompt: '字'.repeat(12001) })).toThrow();
    expect(() => parseAiSettings({ ...value, chineseRevisionPrompts: [12] })).toThrow();
  });
  it.each(['zh-TW', 'en', 'vi'] as const)('accepts and enforces %s feedback without adding a translation', language => {
    expect(parseAiSettings({ ...DEFAULT_AI_SETTINGS, feedbackLanguage: language }).feedbackLanguage).toBe(language);
    expect(feedbackLanguageRule(language)).toContain('only');
    const text = { 'zh-TW': 'ZH: 請補充理由，原句 "I agree." 可保留。', en: 'EN: Add a reason for your position.', vi: 'VI: Hãy bổ sung lý do cho quan điểm.' }[language];
    expect(hasSingleLanguageFeedback(text, language)).toBe(true);
    expect(hasSingleLanguageFeedback(text + '\nEN: Unrequested translation.', language)).toBe(false);
    const prompt = buildPracticeRevisionPrompt({ questionType: 'essay_writing', promptText: 'Task', studentAnswer: 'English draft.', feedbackLanguage: language });
    expect(prompt).toContain('English draft.'); expect(prompt).toContain('Start the complete feedback with one');
  });
  it('rejects partial Vietnamese assessment blocks', () => {
    expect(hasCompleteVietnameseAssessment('EN: Good work.\nVI: Bài viết tốt.')).toBe(true);
    expect(hasCompleteVietnameseAssessment('EN: ' + 'Detailed feedback. '.repeat(40) + '\nVI: Tốt.')).toBe(false);
    expect(hasCompleteVietnameseAssessment('EN: One\nVI: Một\nEN: Two\nVI: Hai')).toBe(false);
  });
  it('defaults legacy activities to one round and validates all editable fields', () => {
    expect(parseAiSettings(null)).toEqual(DEFAULT_AI_SETTINGS);
    for (const change of [
      { revisionLimit: -1 }, { revisionLimit: 100 }, { revisionLimit: 2.5 }, { revisionLimit: '2' }, { scoreLimit: 0 }, { scoreLimit: 100 }, { scoreLimit: 2.5 }, { scoreLimit: '4' }, { revisionPrompts: [] },
      { revisionPrompts: ['', 1] }, { feedbackLanguage: 'fr' }, { scorePrompt: 'x'.repeat(12001) },
    ]) expect(() => parseAiSettings({ ...DEFAULT_AI_SETTINGS, ...change })).toThrow();
    expect(parseAiSettings({ ...DEFAULT_AI_SETTINGS, scoreLimit: 4 }).scoreLimit).toBe(1);
    expect(parseAiSettings({ ...DEFAULT_AI_SETTINGS, revisionLimit: 4 }).revisionTopics).toHaveLength(3);
    expect(parseAiSettings({ ...DEFAULT_AI_SETTINGS, revisionLimit: 0 }).revisionLimit).toBe(0);
  });

  it('gives pre/post tests no advice and practice zero to two rounds', () => {
    expect(adviceLimitFor('assessment', { revisionLimit: 3 })).toBe(0);
    expect(adviceLimitFor('practice', { revisionLimit: 0 })).toBe(0);
    expect(adviceLimitFor('practice', { revisionLimit: 2 })).toBe(2);
    expect(adviceLimitFor('practice', { revisionLimit: 9 })).toBe(2);
  });

  it('uses the selected teacher prompt and supplies prior work without changing JSON requirements', () => {
    const prompt = buildPracticeRevisionPrompt({ questionType: 'essay_writing', promptText: 'School life',
      studentAnswer: 'My revised draft.', teacherPrompt: 'Compare development only.', feedbackLanguage: 'en-vi',
      previousRevision: { inputContent: 'My first draft.', feedback: 'Develop the reasons.' } });
    expect(prompt).toContain('Compare development only.');
    expect(prompt).toContain('My first draft.');
    expect(prompt).toContain('Develop the reasons.');
    expect(prompt).toContain('My revised draft.');
    expect(prompt).toContain('Return valid JSON only');
    expect(prompt).toContain('English followed by Vietnamese');
    expect(prompt).not.toContain('Traditional Chinese');
  });

  it('applies selected advice themes separately while keeping bilingual rules', () => {
    const common = { questionType: 'essay_writing', promptText: 'School life', studentAnswer: 'My draft', feedbackLanguage: 'en-vi' as const };
    const grammar = buildPracticeRevisionPrompt({ ...common, teacherTopic: 'grammar' });
    const structure = buildPracticeRevisionPrompt({ ...common, teacherTopic: 'structure' });
    expect(grammar).toContain('Focus the formative advice on vocabulary choice, grammar');
    expect(structure).toContain('Focus the formative advice on organization, coherence');
    expect(grammar).toContain('English followed by Vietnamese');
    expect(structure).toContain('English followed by Vietnamese');
    const first = buildPracticeRevisionPrompt({ ...common, teacherTopic: 'grammar', teacherPrompt: 'Check verb tense first.' });
    const second = buildPracticeRevisionPrompt({ ...common, teacherTopic: 'structure', teacherPrompt: 'Check paragraph order first.' });
    expect(first).toContain('Check verb tense first.');
    expect(first).not.toContain('Check paragraph order first.');
    expect(second).toContain('Check paragraph order first.');
    expect(second).not.toContain('Check verb tense first.');
  });

  it.each(['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'])(
    'removes contradictory Chinese and label instructions for %s', (questionType) => {
      const prompt = buildPracticeRevisionPrompt({ questionType, promptText: 'Task', studentAnswer: 'Draft', feedbackLanguage: 'en-vi' });
      expect(prompt).not.toMatch(/Traditional Chinese|繁體中文|Do not use labels/);
      expect(prompt).toContain('EN: and VI:');
    });
});

describe('corpus switch in AI settings', () => {
  it('keeps the corpus switch and treats a missing one as on', () => {
    const base = { revisionLimit: 1, scoreLimit: 1, revisionPrompts: [''], scorePrompt: '', feedbackLanguage: 'en-zh' };
    expect(parseAiSettings(base).corpusEnabled).toBe(true);
    expect(parseAiSettings({ ...base, corpusEnabled: false }).corpusEnabled).toBe(false);
    expect(parseAiSettings(null).corpusEnabled).toBe(true);
    expect(() => parseAiSettings({ ...base, corpusEnabled: 'no' })).toThrow();
  });
});
