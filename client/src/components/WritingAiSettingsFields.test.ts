import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import WritingAiSettingsFields from './WritingAiSettingsFields';
import { defaultWritingAiSettings, type WritingAiSettings } from '../utils/writingAiSettings';
import AiFeedbackDisplay from './AiFeedbackDisplay';

describe('AI settings and bilingual display', () => {
  it.each(['en', 'zh-TW'] as const)('uses the available language for single-language feedback in %s UI', locale => {
    for (const feedback of ['ZH: 請補充理由。', 'EN: Add reasons.']) {
      const html = renderToStaticMarkup(React.createElement(AiFeedbackDisplay, { locale, feedback }));
      expect(html).toContain(feedback.slice(4));
      expect(html).not.toContain('feedback-switch');
    }
  });
  it.each(['en', 'zh-TW'] as const)('shows one matching version for question and overall feedback in %s UI', locale => {
    for (const feedback of ['EN: Add reasons.\nZH: 請補充理由。\nVI:', { en: 'Add reasons.', 'zh-TW': '請補充理由。' }]) {
      const html = renderToStaticMarkup(React.createElement(AiFeedbackDisplay, { locale, feedback }));
      expect(html).toContain(locale === 'en' ? 'Add reasons.' : '請補充理由。');
      expect(html).not.toContain(locale === 'en' ? '請補充理由。' : 'Add reasons.');
      expect(html).toContain('lang="' + locale + '" aria-pressed="true"');
      expect(html).not.toContain('lang="vi"');
      expect(html.match(/<button/g)).toHaveLength(2);
    }
  });
  it('only shows the configured number of prompt editors and keeps scoring separate', () => {
    const render = (revisionLimit: number) => renderToStaticMarkup(React.createElement(WritingAiSettingsFields, {
      value: { ...defaultWritingAiSettings, revisionLimit }, practice: true, onChange: () => undefined }));
    expect(render(0)).not.toContain('ai-revision-topic-0');
    expect(render(1)).toContain('chinese-ai-revision-0');
    expect(render(1)).toContain('ai-revision-topic-0');
    expect(render(1)).not.toContain('chinese-ai-revision-1');
    expect(render(2)).toContain('chinese-ai-revision-1');
    expect(render(2)).toContain('ai-score-prompt');
    // Legacy three- and four-round sets are capped at two.
    expect(render(4)).not.toContain('chinese-ai-revision-2');
    expect(render(2)).toContain('<option value="grammar">文法</option>');
    expect(render(2)).toContain('<option value="both" selected="">文法＋內容</option>');
    expect(render(2)).not.toContain('ai-scaffold-threshold');
    expect(render(2)).toContain('內容發展與任務達成、組織與連貫性、語言複雜度、語言準確度、語用適切性');
    expect(render(2)).toContain('href="/efl-toolkit/index.html"');
    expect(render(2)).toContain('英文＋越南語');
    const exam = renderToStaticMarkup(React.createElement(WritingAiSettingsFields, {
      value: defaultWritingAiSettings, practice: false, onChange: () => undefined }));
    expect(exam).not.toContain('ai-revision-limit');
    expect(exam).toContain('合計 20 分');
    expect(render(2)).toContain('評分補充事項');
    expect(render(2)).toContain('placeholder="選填"');
    // Each explanation is a help line under its field (it was a tooltip behind a help button).
    expect(render(2)).toContain('id="ai-corpus-help"');
    expect(render(2)).not.toContain('role="tooltip"');
  });

  it('offers the corpus switch on practice sets, on by default, with the note on when it takes effect', () => {
    const renderPracticeFields = (overrides: Partial<WritingAiSettings>) => renderToStaticMarkup(React.createElement(WritingAiSettingsFields, {
      value: { ...defaultWritingAiSettings, ...overrides }, practice: true, onChange: () => undefined }));
    const box = (html: string) => html.match(/<input[^>]*id="ai-corpus-enabled"[^>]*>/)?.[0] ?? '';
    const html = renderPracticeFields({});
    expect(box(html)).toContain('type="checkbox"');
    expect(box(html)).toContain('checked');
    expect(html).toContain('重新發布後才開始的作答');
    expect(box(renderPracticeFields({ corpusEnabled: false }))).toContain('type="checkbox"');
    expect(box(renderPracticeFields({ corpusEnabled: false }))).not.toContain('checked');
    const exam = renderToStaticMarkup(React.createElement(WritingAiSettingsFields, {
      value: defaultWritingAiSettings, practice: false, onChange: () => undefined }));
    expect(exam).not.toContain('ai-corpus-enabled');
  });

  it.each(['en', 'zh-TW'] as const)('keeps the EN/VI switch and full English version in %s UI', (locale) => {
    const html = renderToStaticMarkup(React.createElement(AiFeedbackDisplay, { locale, feedback:
      'EN: Add reasons.\nSummary\nRevise carefully.\nVI: Thêm lý do.\nSửa bài cẩn thận.'
    }));
    expect(html).toContain('Add reasons.');
    expect(html).toContain('Revise carefully.');
    expect(html).toContain('lang="vi" aria-pressed="false"');
    expect(html).not.toContain('Thêm lý do.');
  });
});
