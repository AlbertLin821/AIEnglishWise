import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import WritingAiSettingsFields from './WritingAiSettingsFields';
import { defaultWritingAiSettings } from '../utils/writingAiSettings';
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
    expect(render(1)).toContain('chinese-ai-revision-0');
    expect(render(1)).not.toContain('chinese-ai-revision-1');
    expect(render(2)).toContain('chinese-ai-revision-1');
    expect(render(2)).toContain('ai-score-prompt');
    expect(render(3)).toContain('chinese-ai-revision-2');
    expect(render(4)).not.toContain('chinese-ai-revision-3');
    expect(render(4)).toContain('id="ai-revision-limit" class="form-input" type="number"');
    expect(render(3)).not.toContain('ai-score-limit');
    expect(render(3)).not.toContain('ai-scaffold-threshold');
    expect(render(3)).not.toContain('ai-revision-topic');
    expect(render(2)).toContain('英文＋越南語');
    expect(render(2)).toContain('id="efl-band"');
    expect(render(2)).toContain('value="A2" selected');
    expect(render(2)).toContain('href="/efl-toolkit/index.html"');
    const exam = renderToStaticMarkup(React.createElement(WritingAiSettingsFields, {
      value: defaultWritingAiSettings, practice: false, onChange: () => undefined }));
    expect(exam).not.toContain('efl-band');
    expect(exam).not.toContain('ai-revision-limit');
    expect(exam).toContain('合計 20 分');
    expect(render(2)).toContain('評分補充事項');
    expect(render(2)).toContain('placeholder="選填"');
    expect(render(2)).toContain('role="tooltip"');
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
