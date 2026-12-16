import { describe, expect, it } from 'vitest';
import { adviceTitleZh, parseAdviceFeedback } from './adviceFeedback';

// Copied from a real one-line advice that showed as a single unreadable paragraph.
const ONE_LINE = 'AI Revision Suggestions What You Did Well EN: You included numbers from the table and compared students’ needs with their interest in joining a workshop. This is useful evidence for your advice. ZH: 你引用了表格中的數字，也比較了學生的需求與參加工作坊的意願。這是提出建議時有用的證據。 Priority 1: Content and Task Response EN: Your position is not clear yet because “about it” does not say which workshop you recommend. ZH: 目前你的立場還不清楚，因為 “about it” 沒有說明你建議哪一種工作坊。 Priority 2: Organization and Cohesion EN: Put the topic sentence first, then give the relevant numbers. ZH: 先寫主題句，再提供相關數字。 Priority 3: Language Use EN: Check these important language points: 1. Original: “about it” Think about: Does “it” clearly name the workshop topic? Possible revision: “about sleep” or “about stress” 2. Original: “accoding to the table” Think about: Check the spelling and capitalize the first word of the sentence. Possible revision: “According to the table,” ZH: 請檢查以下重要語言問題： 1. 原文：“about it” 想一想：“it” 是否清楚指出工作坊的主題？ 可能的修改：“about sleep” 或 “about stress” 2. 原文：“accoding to the table” 想一想：檢查拼字，並將句首第一個字母大寫。 可能的修改：“According to the table,” Revision Checklist EN: □ I clearly stated my opinion. ZH: □ 我清楚表達了自己的看法。 EN: □ I supported each reason with an explanation or example. ZH: □ 我為每個理由提供了解釋或例子。 EN: Revise the paragraph in your own words before requesting AI assessment. ZH: 請先用自己的話修改段落，再請 AI 評估。';

describe('parseAdviceFeedback', () => {
  it('splits one-line advice into titled sections with English and Chinese paired', () => {
    const sections = parseAdviceFeedback(ONE_LINE);
    expect(sections.map(section => section.title)).toEqual([
      'What You Did Well',
      'Priority 1: Content and Task Response',
      'Priority 2: Organization and Cohesion',
      'Priority 3: Language Use',
      'Revision Checklist',
    ]);
    const [well] = sections;
    expect(well.pairs).toHaveLength(1);
    expect(well.pairs[0].primary.lang).toBe('EN');
    expect(well.pairs[0].translation?.lang).toBe('ZH');
    expect(well.pairs[0].translation?.lead).toContain('你引用了表格中的數字');
  });

  it('turns numbered language points into original → revision items in both languages', () => {
    const language = parseAdviceFeedback(ONE_LINE)[3].pairs[0];
    expect(language.primary.lead).toBe('Check these important language points:');
    expect(language.primary.issues).toEqual([
      { original: '“about it”', think: 'Does “it” clearly name the workshop topic?', revision: '“about sleep” or “about stress”' },
      { original: '“accoding to the table”', think: 'Check the spelling and capitalize the first word of the sentence.', revision: '“According to the table,”' },
    ]);
    expect(language.translation?.issues[1].revision).toBe('“According to the table,”');
  });

  it('turns □ lines into checklist items and keeps the closing reminder apart', () => {
    const checklist = parseAdviceFeedback(ONE_LINE)[4];
    expect(checklist.pairs.map(pair => pair.primary.checks)).toEqual([
      ['I clearly stated my opinion.'],
      ['I supported each reason with an explanation or example.'],
      [],
    ]);
    expect(checklist.pairs[2].primary.lead).toBe('Revise the paragraph in your own words before requesting AI assessment.');
    expect(checklist.pairs[0].translation?.checks).toEqual(['我清楚表達了自己的看法。']);
  });

  it('keeps advice with line breaks and no labels readable', () => {
    const sections = parseAdviceFeedback('What You Did Well\nClear opinion.\n\nRevision Checklist\n□ I checked grammar.\n□ I added an example.');
    expect(sections.map(section => section.title)).toEqual(['What You Did Well', 'Revision Checklist']);
    expect(sections[1].pairs[0].primary.checks).toEqual(['I checked grammar.', 'I added an example.']);
    expect(parseAdviceFeedback('只是一段沒有標題的建議。')[0]).toMatchObject({ title: null });
    expect(parseAdviceFeedback('')).toEqual([]);
  });

  it('labels known headings in Chinese', () => {
    expect(adviceTitleZh('Priority 1: Content and Task Response')).toBe('優先 1：內容與任務回應');
    expect(adviceTitleZh('Revision Checklist')).toBe('修改檢查清單');
    expect(adviceTitleZh('Something else')).toBeNull();
  });
});
