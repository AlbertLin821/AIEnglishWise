import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import WritingExamWorkspace from './WritingExamWorkspace';

function renderWorkspace(answer = '', type = 'general_paragraph_writing', hintCount = 3, mode: 'exam' | 'practice' = 'practice', extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    React.createElement(WritingExamWorkspace, {
      question: {
        id: 99,
        type,
        orderNum: 1,
        content: 'Write a paragraph about responsible AI use.',
        contentJson: {
          directionsHtml: 'Read the task before you write.',
          writingPointsHtml: 'Give two reasons and one example.',
          hints: hintCount !== 3 ? Array.from({ length: hintCount }, (_, i) => ({ level: i + 1, contentHtml: `Hint ${i + 1}` })) : [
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
      mode,
      onChange: () => undefined,
      onFocus: () => undefined,
      onBlur: () => undefined,
      onCompositionStart: () => undefined,
      onCompositionEnd: () => undefined,
      ...extra,
    }),
  );
}

describe('WritingExamWorkspace practice tools', () => {
  it('keeps focus mode available without an empty practice toolbar in a timed exam', () => {
    const exam = renderWorkspace('', 'general_paragraph_writing', 3, 'exam');
    expect(exam).toContain('exam-focus-btn');
    expect(exam).not.toContain('exam-writing-toolbar');
    expect(exam).not.toContain('data-hint-level');
    expect(exam).not.toContain('exam-ai-actions');
  });

  it('shows exactly the configured number of hint controls, including zero and more than three', () => {
    for (const count of [0, 1, 2, 5]) {
      const html = renderWorkspace('', 'essay_writing', count);
      expect(html.match(/data-hint-level=/g)?.length ?? 0).toBe(count);
      if (count === 5) expect(html).toContain('提示 5');
    }
  });
  it('renders semantic bulb tooltips without exposing legacy hint titles', () => {
    const html = renderWorkspace();
    expect(html).toContain('提示 1｜理解題目');
    expect(html).toContain('提示 2｜整理內容');
    expect(html).toContain('提示 3｜組織寫作');
    expect(html).not.toContain('舊標題');
    expect(html.match(/role="tooltip"/g)?.length).toBe(4);
    expect(html.match(/data-used="false"/g)?.length).toBe(3);
  });

  it('keeps AI tools focusable with an explained disabled state until a draft exists', () => {
    const emptyHtml = renderWorkspace();
    expect(emptyHtml).toContain('aria-disabled="true"');
    expect(emptyHtml).toContain('請先輸入草稿內容，再使用 AI 功能。');

    const draftHtml = renderWorkspace('AI can support careful learning.');
    expect(draftHtml).toContain('aria-disabled="false"');
  });

  it('requires an email body before enabling advice and scoring', () => {
    const headers = 'To: instructor@example.org\nSubject: Extension\n\n';
    const render = (body: string) => renderWorkspace(headers + body, 'email_writing', 0, 'practice', { onAiScore: () => undefined });
    expect(render('  ').match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(render('Could I submit this on Friday?').match(/aria-disabled="false"/g)).toHaveLength(2);
  });

  it('does not render the removed accept-AI-suggestion control', () => {
    const html = renderWorkspace('AI can support careful learning.');
    expect(html).not.toContain('接受AI建議');
    expect(html).not.toContain('接受 AI 建議');
  });

  it('renders the simplified Essay Writing tools and hides extra prompt blocks', () => {
    const html = renderWorkspace('This is my essay draft.', 'essay_writing');
    expect(html).toContain('AI 建議');
    expect(html).not.toContain('AI 批改');
    expect(html).not.toContain('Read the task before you write.');
    expect(html).not.toContain('Give two reasons and one example.');
  });
});

const renderWith = (extra: Record<string, unknown>) => renderWorkspace('', 'general_paragraph_writing', 3, 'practice', extra);
const corpusSearch = async () => ({ query: '', total: 0, capped: false, before: [], after: [], lines: [] });

describe('corpus button', () => {
  it('appears in the practice toolbar when the room hands over a search function', () => {
    expect(renderWith({ corpusSearch })).toContain('data-corpus-toggle');
  });
  it.each([
    ['there is no search function', {}],
    ['the workspace is in exam mode', { corpusSearch, mode: 'exam' }],
    ['the answer is read-only', { corpusSearch, readOnly: true }],
    ['the EFL support panel replaces the toolbar', { corpusSearch, practiceSupport: React.createElement('div') }],
  ])('is hidden when %s', (_name, extra) => {
    expect(renderWith(extra)).not.toContain('data-corpus-toggle');
  });
  it('starts closed', () => {
    const html = renderWith({ corpusSearch });
    const button = html.match(/<button[^>]*data-corpus-toggle[^>]*>/)?.[0] ?? '';
    expect(button).toContain('aria-expanded="false"');
    expect(html).not.toContain('class="corpus-panel"');
  });
});

it('places the tutor inside the writing area before the editor', () => {
  const html = renderWorkspace('', 'essay_writing', 0, 'practice', { scaffoldPanel: '懂你的 AI 小老師' });
  expect(html.indexOf('exam-writing-zone')).toBeGreaterThan(-1);
  expect(html.indexOf('懂你的 AI 小老師')).toBeGreaterThan(html.indexOf('exam-writing-zone'));
  expect(html.indexOf('懂你的 AI 小老師')).toBeLessThan(html.indexOf('exam-writing-workbench'));
});
