import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import WritingAiSettingsFields from './WritingAiSettingsFields';
import { defaultWritingAiSettings } from '../utils/writingAiSettings';
import AiFeedbackDisplay from './AiFeedbackDisplay';

describe('AI settings and bilingual display', () => {
  it.each(['en', 'zh-TW'] as const)('preserves configured Chinese, English and bilingual feedback in %s UI', locale => {
    for (const feedback of ['ZH: 請補充理由。', 'EN: Add reasons.', 'EN: Add reasons.\nZH: 請補充理由。']) {
      const html = renderToStaticMarkup(React.createElement(AiFeedbackDisplay, { locale, feedback }));
      for (const line of feedback.split('\n')) expect(html).toContain(line);
    }
  });
  it('only shows the configured number of prompt editors and keeps scoring separate', () => {
    const render = (revisionLimit: number) => renderToStaticMarkup(React.createElement(WritingAiSettingsFields, {
      value: { ...defaultWritingAiSettings, revisionLimit }, practice: true, onChange: () => undefined }));
    expect(render(1)).toContain('ai-revision-topic-0');
    expect(render(1)).not.toContain('ai-revision-prompt-1');
    expect(render(2)).toContain('ai-revision-topic-1');
    expect(render(2)).toContain('ai-revision-prompt-0');
    expect(render(2)).toContain('ai-revision-prompt-1');
    expect(render(1)).not.toContain('ai-revision-prompt-1');
    expect(render(2)).toContain('ai-score-prompt');
    expect(render(3)).toContain('ai-revision-topic-2');
    expect(render(4)).not.toContain('ai-revision-topic-3');
    expect(render(4)).toContain('id="ai-revision-limit" class="form-input" type="number"');
    expect(render(3)).not.toContain('ai-score-limit');
    expect(render(3)).toContain('type="number"');
    expect(render(2)).toContain('英文＋越南語');
    expect(render(2)).toContain('單字與文法');
    const custom = renderToStaticMarkup(React.createElement(WritingAiSettingsFields, {
      value: { ...defaultWritingAiSettings, revisionTopics: ['custom', 'both', 'both'] }, practice: true, onChange: () => undefined }));
    expect(custom).toContain('ai-revision-prompt-0');
    expect(render(2)).toContain('評分補充事項');
    expect(render(2)).toContain('placeholder="選填"');
    expect(render(2)).toContain('role="tooltip"');
  });

  it.each(['en', 'zh-TW'] as const)('retains both languages and all feedback sections in %s UI', (locale) => {
    const html = renderToStaticMarkup(React.createElement(AiFeedbackDisplay, { locale, feedback:
      'EN: Add reasons.\nSummary\nRevise carefully.\nVI: Thêm lý do.\nSửa bài cẩn thận.'
    }));
    expect(html).toContain('Add reasons.');
    expect(html).toContain('Thêm lý do.');
    expect(html).toContain('Sửa bài cẩn thận.');
  });
});
