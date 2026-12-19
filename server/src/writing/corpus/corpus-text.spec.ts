import { CORPUS_LIMITS, normalizeWord, parseCorpusQuery, splitSentences, stemsOf, tokenizeWords } from './corpus-text';

describe('normalizeWord', () => {
  it.each([
    [['apologize', 'apologized', 'apologizing', 'apologizes']], [['apology', 'apologies']],
    [['use', 'used', 'using', 'uses']], [['hope', 'hoped', 'hoping', 'hopes']], [['hop', 'hopped', 'hopping', 'hops']],
    [['delay', 'delayed', 'delays', 'delaying']], [['reply', 'replied', 'replies', 'replying']],
    [['try', 'tried', 'tries', 'trying']], [['agree', 'agreed', 'agrees', 'agreeing']],
    [['need', 'needs', 'needed', 'needing']], [['increase', 'increased', 'increases', 'increasing']],
    [['provide', 'provided', 'provides', 'providing']], [['write', 'writes', 'writing']],
    [['go', 'goes', 'going']], [['do', 'does', 'doing']], [['be', 'being']], [['add', 'added', 'adding', 'adds']],
    [['stop', 'stopped', 'stopping', 'stops']], [['play', 'played', 'plays', 'playing']], [['tie', 'tied', 'ties']],
    [['business', 'businesses']], [['university', 'universities']], [['generate', 'generated', 'generates', 'generating']],
    [['student', 'students', "student's", 'students’']], [['refer', 'referred', 'referring', 'refers']],
    [['hesitate', 'hesitated', 'hesitates', 'hesitating']], [['focus', 'focuses']], [['evening', 'evenings']],
  ])('treats %j as one word', (group) => {
    expect(new Set(group.map(normalizeWord)).size).toBe(1);
  });

  it.each([
    ['apologize', 'apology'], ['general', 'generate'], ['university', 'universe'], ['use', 'us'], ['one', 'on'],
    ['evening', 'even'], ['news', 'new'], ['his', 'hi'], ['was', 'wa'], ['its', 'it'], ['during', 'dure'],
    ['policy', 'police'], ['hope', 'hop'], ['plane', 'plan'], ['care', 'car'], ['thing', 'thin'], ['need', 'nee'],
  ])('keeps %s and %s apart', (a, b) => {
    expect(normalizeWord(a)).not.toBe(normalizeWord(b));
  });

  it('ignores case and leaves one- and two-letter words alone', () => {
    expect(normalizeWord('Apologized')).toBe(normalizeWord('apologize'));
    expect(['is', 'as', 'us', 'a', 'I'].map(normalizeWord)).toEqual(['is', 'as', 'us', 'a', 'i']);
  });
});

describe('tokenizeWords', () => {
  it('keeps apostrophes and hyphens inside a word and reports positions in the original text', () => {
    const text = 'Don’t hesitate to re-send the students’ files.';
    const tokens = tokenizeWords(text);
    expect(tokens.map((t) => t.word)).toEqual(["don't", 'hesitate', 'to', 're-send', 'the', 'students', 'files']);
    expect(text.slice(tokens[0]!.start, tokens[0]!.end)).toBe('Don’t');
    expect(text.slice(tokens[3]!.start, tokens[3]!.end)).toBe('re-send');
  });
  it('ignores digits, Chinese and punctuation', () => {
    expect(tokenizeWords('2025 年成長 38% (see Fig. 2)').map((t) => t.word)).toEqual(['see', 'fig']);
  });
  it('stemsOf lines up with tokenizeWords', () => {
    expect(stemsOf('I apologized for the delays.')).toEqual(['i', 'apologiz', 'for', 'the', 'delai']);
  });
});

describe('splitSentences', () => {
  it('splits on line breaks and sentence punctuation, keeping lines without a final period', () => {
    expect(splitSentences('Dear Ms. Chen,\r\n\r\nI am sorry for the late reply. Please see the file below!  Is that OK?\nBest regards,'))
      .toEqual(['Dear Ms. Chen,', 'I am sorry for the late reply.', 'Please see the file below!', 'Is that OK?', 'Best regards,']);
  });
  it('does not split after common abbreviations or inside decimals', () => {
    expect(splitSentences('We sell fruit, e.g. apples. Dr. Lin agreed. Sales rose by 3.5 percent. See p. 4 i.e. the last page.'))
      .toEqual(['We sell fruit, e.g. apples.', 'Dr. Lin agreed.', 'Sales rose by 3.5 percent.', 'See p. 4 i.e. the last page.']);
  });
  it('keeps a closing quote with its sentence and turns non-breaking spaces into spaces', () => {
    expect(splitSentences('He said, “Thank you.” Then he\u00a0left.')).toEqual(['He said, “Thank you.”', 'Then he left.']);
  });
  it('splits on a lone carriage return', () => {
    expect(splitSentences('Best regards\rAnna')).toEqual(['Best regards', 'Anna']);
  });
  it('drops pieces with no English word', () => {
    expect(splitSentences('   \n這是中文。\n12345\n---\nOK.')).toEqual(['OK.']);
  });
  it('cuts a sentence longer than the limit at a space, losing no word', () => {
    const long = Array.from({ length: 300 }, (_, i) => `word${'x'.repeat(i % 5)}`).join(' ');
    const parts = splitSentences(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= CORPUS_LIMITS.sentenceChars)).toBe(true);
    expect(parts.join(' ')).toBe(long);
  });
});

describe('parseCorpusQuery', () => {
  it('trims, lowercases and collapses spaces', () => {
    expect(parseCorpusQuery('  Apologize   FOR ')).toEqual({ words: ['apologize', 'for'], stems: ['apologiz', 'for'] });
    expect(parseCorpusQuery('don’t')?.words).toEqual(["don't"]);
    expect(parseCorpusQuery('follow-up')?.words).toEqual(['follow-up']);
  });
  it.each(['', '   ', '道歉', 'sorry 4 u', 'apologize!', 'a b c d e f', 'x'.repeat(61), "'", '-'])('rejects %j', (raw) => {
    expect(parseCorpusQuery(raw)).toBeNull();
  });
});
