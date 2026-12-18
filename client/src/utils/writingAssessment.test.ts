import { describe, expect, it } from 'vitest';
import { feedbackVersions } from './aiFeedbackLocale';
import { parseWritingAssessment } from './writingAssessment';

describe('writing feedback reports', () => {
  it('handles Markdown language tags and section headings from essay grading', () => {
    const { versions } = feedbackVersions([
      '**EN:**', '# English Essay Assessment', '**Overall Score:** 24 / 40',
      '## Analytic Results', '### Introduction and Thesis Statement', '- **Score:** 3 / 5',
      'CEFR Indicator: B1', 'Evidence: a claim', '**ZH**：', '總分：24 / 40', '分項分析',
      '引言與主旨', '得分：3 / 5', '證據：論點',
    ].join('\n'));
    for (const lang of ['zh-TW', 'en'] as const) {
      const report = parseWritingAssessment(versions.get(lang)!);
      expect(report?.total).toBe('24 / 40');
      expect(report?.criteria[0].score).toBe('3 / 5');
    }
  });

  it.each(['Academic Chart Description', 'Email Writing', 'Academic Discussion Writing'])(
    'matches each %s revision with its own score, including fractional scores', title => {
      const names = ['Task Completion (TC)', 'Coherence and Cohesion (CC)', 'Lexical Resource (LR)', 'Grammatical Range and Accuracy (GRA)'];
      const report = parseWritingAssessment([
        title + ' Assessment', 'CEFR Level: B1', 'Overall Writing Score: 2 / 5', 'Dimension Scores',
        ...names.map((name, i) => name + ': ' + (i + 0.5) + '/5'), 'Revision Suggestions',
        ...names.slice().reverse().flatMap(name => [name, 'Improve ' + name.slice(0, 4)]),
      ].join('\n'));
      expect(report?.criteria).toHaveLength(4);
      expect(report?.criteria[2]).toMatchObject({ title: names[2], score: '2.5/5', lines: ['Improve Lexi'] });
      expect(report?.metadata).toEqual(['CEFR Level: B1']);
    });

  it('renders the four-axis diagnostic format without adding a translation', () => {
    const report = parseWritingAssessment('英語四向度評分　11 / 20\n\nA 內容發展　2 / 5\n「short」缺少例子。\n\nB 語言複雜度　3 / 5\nC 語言準確度　2 / 5\nD 語用適切性　4 / 5');
    expect(report?.criteria).toHaveLength(4);
    expect(report?.criteria[0].lines).toEqual(['「short」缺少例子。']);
    expect(report?.total).toBe('11 / 20');
  });
  it('keeps the complete content per language and ignores empty markers', () => {
    const { versions } = feedbackVersions('EN:\r\nExample. ZH：範例。\nVI:\nThêm lý do.\nSửa bài.\nEN: Next.\nVI:');
    expect(versions.get('zh-TW')).toBe('範例。');
    expect(versions.get('en')).toBe('Example.\nNext.');
    expect(versions.get('vi')).toBe('Thêm lý do.\nSửa bài.');
    expect(feedbackVersions('EN: One.\nZH:\nVI:').versions.size).toBe(1);
  });

  it('separates zero scores, CEFR, evidence and multiple recommendations', () => {
    const report = parseWritingAssessment([
      '段落寫作評量', '總分：0 / 25', '表現描述：有限段落', '總體評論', '請說明原因。',
      '分項分析', '任務完成', '分數：0 / 5', 'CEFR 指標：A1', '證據：good', '評論：缺乏例子。',
      '語言', '分數：0 / 5', '評論：請加標點。', '重要語言更正', '原文：good', '建議修正：Good.',
      '優先改進方向', '1. 寫出理由。', '2. 舉例。',
    ].join('\n'));
    expect(report?.total).toBe('0 / 25');
    expect(report?.overview.lines).toEqual(['請說明原因。']);
    expect(report?.criteria).toHaveLength(2);
    expect(report?.criteria[0]).toEqual({ title: '任務完成', score: '0 / 5', level: 'A1', lines: ['證據：good', '評論：缺乏例子。'] });
    expect(report?.sections[1].lines).toHaveLength(2);
  });

  it('keeps unknown content in English reports and falls back for ordinary comments', () => {
    const report = parseWritingAssessment('Essay Writing Assessment\nOverall Score: 20 / 40\nAnalytic Results\nVocabulary\nScore: 3 / 5\nMore details\nStrengths\nPrecise verbs.');
    expect(report?.criteria[0].lines).toEqual(['More details']);
    expect(report?.sections[0].lines).toEqual(['Precise verbs.']);
    expect(parseWritingAssessment('Overall Score: 4 / 5\nWell done.')).toBeNull();
  });
});
