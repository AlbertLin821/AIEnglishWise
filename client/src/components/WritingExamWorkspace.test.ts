import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import WritingExamWorkspace from './WritingExamWorkspace';

function renderWorkspace(answer = ''): string {
  return renderToStaticMarkup(
    React.createElement(WritingExamWorkspace, {
      question: {
        id: 99,
        type: 'general_paragraph_writing',
        orderNum: 1,
        content: 'Write a paragraph about responsible AI use.',
        contentJson: {
          directionsHtml: 'Read the task before you write.',
          writingPointsHtml: 'Give two reasons and one example.',
          hints: [
            {
              level: 1,
              title: '舊標題',
              contentHtml: '<p>Check the audience and purpose.</p>',
            },
            {
              level: 2,
              title: '舊標題',
              contentHtml: '<p>List keywords and examples.</p>',
            },
            {
              level: 3,
              title: '舊標題',
              contentHtml: '<p>Plan the paragraph structure.</p>',
            },
          ],
        },
      },
      questionIndex: 0,
      totalQuestions: 1,
      userAnswer: answer,
      wordCount: answer ? 4 : 0,
      imageSrc: '',
      locale: 'zh-TW',
      submitting: false,
      placeholder: '開始作答…',
      mode: 'practice',
      onChange: () => undefined,
      onFocus: () => undefined,
      onBlur: () => undefined,
      onCompositionStart: () => undefined,
      onCompositionEnd: () => undefined,
    }),
  );
}

describe('WritingExamWorkspace practice tools', () => {
  it('renders semantic bulb tooltips without exposing legacy hint titles', () => {
    const html = renderWorkspace();
    expect(html).toContain('提示 1｜理解題目');
    expect(html).toContain('提示 2｜整理內容');
    expect(html).toContain('提示 3｜組織寫作');
    expect(html).not.toContain('舊標題');
    expect(html.match(/role="tooltip"/g)?.length).toBe(5);
    expect(html.match(/data-used="false"/g)?.length).toBe(3);
  });

  it('keeps AI tools focusable with an explained disabled state until a draft exists', () => {
    const emptyHtml = renderWorkspace();
    expect(emptyHtml).toContain('aria-disabled="true"');
    expect(emptyHtml).toContain('請先輸入草稿內容，再使用 AI 功能。');

    const draftHtml = renderWorkspace('AI can support careful learning.');
    expect(draftHtml).toContain('aria-disabled="false"');
  });

  it('does not render the removed accept-AI-suggestion control', () => {
    const html = renderWorkspace('AI can support careful learning.');
    expect(html).not.toContain('接受AI建議');
    expect(html).not.toContain('接受 AI 建議');
  });
});
