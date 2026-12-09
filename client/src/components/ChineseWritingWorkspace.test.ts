import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import WritingExamWorkspace from './WritingExamWorkspace';

describe('Chinese writing workspace', () => {
  it('keeps Chinese hints and AI controls alongside the three sections', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(createElement(WritingExamWorkspace, {
      question: { id: 1, type: 'chinese_writing', content: '我的家鄉', orderNum: 1,
        contentJson: { writingPointsHtml: '描述家鄉特色', directionsHtml: 'English-only directions', suggestedWordCount: '500', hints: [{ level: 1, contentHtml: '先想一個具體場景' }] } },
      questionIndex: 0, totalQuestions: 1, userAnswer: '我的家鄉很美', wordCount: 0,
      imageSrc: '/old-english-picture.jpg', locale: 'zh-TW', submitting: false,
      placeholder: 'English placeholder', mode: 'practice', onChange: noop, onFocus: noop,
      onBlur: noop, onCompositionStart: noop, onCompositionEnd: noop, onAiRevision: noop, onAiScore: noop,
    }));
    expect(html).toContain('寫作情境與引導');
    expect(html).toContain('寫作區域');
    expect(html).toContain('請在此撰寫中文文章');
    expect(html).toContain('<strong>6</strong>');
    expect(html).not.toContain('English-only directions');
    expect(html).toContain('data-hint-level="1"');
    expect(html).toContain('AI');
    expect(html).not.toContain('old-english-picture');
  });
});
