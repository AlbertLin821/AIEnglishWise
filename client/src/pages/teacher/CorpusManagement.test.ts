import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CorpusList, type CorpusListState } from './CorpusManagement';
import { getTeacherString } from '../../i18n/teacherMessages';

const text = (key: string, vars?: Record<string, string | number>) => getTeacherString('zh-TW', `corpus.${key}`, vars);
const view = (state: CorpusListState, formOpen = false) => renderToStaticMarkup(React.createElement(CorpusList, { state, text, formOpen,
  onAdd: () => undefined, onEdit: () => undefined, onDelete: () => undefined, onRetry: () => undefined }));

describe('CorpusList', () => {
  it('lists each document with its numbers and both actions', () => {
    const html = view({ status: 'ready', totals: { documents: 1, words: 1234 }, categories: ['商務 Email'],
      documents: [{ id: 3, title: 'Reply <emails>', category: '商務 Email', wordCount: 1234, sentenceCount: 87, updatedAt: '2026-12-19T03:00:00.000Z' }] });
    expect(html).toContain('Reply &lt;emails&gt;');
    expect(html).toContain('商務 Email');
    expect(html).toContain('1,234');
    expect(html).toContain('87');
    expect(html).toContain(text('edit'));
    expect(html).toContain(text('delete'));
    // The project's scrolling wrapper, so the table scrolls sideways on a narrow screen.
    expect(html).toMatch(/<div class="table-container"><table/);
    expect(html).not.toContain('table-wrap');
    // The button cell must not inherit the ellipsis clipping of plain table cells.
    expect(html).toContain('class="action-cell"');
    expect(html).toContain('aria-describedby="corpus-doc-3"');
    for (const field of ['colWords', 'colSentences', 'colUpdated', 'colCategory']) {
      expect(html).toContain(`data-label="${text(field)}"`);
    }
  });
  it('invites the first upload when the corpus is empty', () => {
    const html = view({ status: 'ready', totals: { documents: 0, words: 0 }, categories: [], documents: [] });
    expect(html).toContain(text('emptyTitle'));
    expect(html).toContain(text('add'));
    expect(html).not.toContain('<table');
  });
  it('hides the empty state add button while a form is open', () => {
    const html = view({ status: 'ready', totals: { documents: 0, words: 0 }, categories: [], documents: [] }, true);
    expect(html).toContain(text('emptyTitle'));
    expect(html).not.toContain('<button');
  });
  it('shows loading and error states', () => {
    expect(view({ status: 'loading' })).toContain('role="status"');
    const error = view({ status: 'error' });
    expect(error).toContain('role="alert"');
    expect(error).toContain(text('retry'));
    expect(error).toContain('alert-danger');
    expect(error).not.toContain('alert-error');
  });
});

describe('corpus page strings', () => {
  it('exist in all three languages without an em dash', () => {
    const keys = ['title', 'add', 'edit', 'delete', 'retry', 'emptyTitle', 'emptyBody', 'fieldTitle', 'fieldCategory', 'fieldContent',
      'chooseFile', 'fileUnsupported', 'tooLong', 'noSentences', 'saved', 'deleteConfirm', 'trialTitle', 'trialHelp', 'colTitle', 'colCategory',
      'colWords', 'colSentences', 'colUpdated', 'totals', 'loadError', 'saveError',
      // every field of CorpusLabels
      'panel.title', 'panel.placeholder', 'panel.search', 'panel.close', 'panel.before', 'panel.after', 'panel.collocates',
      'panel.examples', 'panel.examplesCapped', 'panel.empty', 'panel.invalid', 'panel.error', 'panel.retry', 'panel.loading',
      'panel.idle', 'panel.noNeighbours', 'panel.unavailable'];
    for (const locale of ['zh-TW', 'en', 'vi'] as const)
      for (const key of keys) {
        const value = getTeacherString(locale, `corpus.${key}`, { count: 2, words: 10, sentences: 3, title: 'T', limit: '300,000', shown: 5, total: 9 });
        expect(value.trim()).not.toBe('');
        expect(value).not.toBe(`corpus.${key}`);
        expect(value).not.toContain('—');
      }
    expect(getTeacherString('vi', 'corpus.title')).toBe('Kho ngữ liệu');
    expect(getTeacherString('vi', 'corpus.panel.search')).toBe('Tìm kiếm');
    expect(text('panel.examplesCapped', { shown: 5 })).toBe('符合的句子很多，只統計前面一部分，顯示前 5 筆例句');
    expect(getTeacherString('en', 'corpus.panel.examplesCapped', { shown: 5 })).toBe('Many sentences match, so only the first part was counted. Showing the first 5 examples');
    expect(text('panel.unavailable')).toBe('這次作答目前不能使用語料庫。');
    expect(getTeacherString('en', 'corpus.panel.unavailable')).toBe('The corpus is not available for this attempt.');
  });
  it('describe the trial search as covering only the teacher\'s own texts', () => {
    for (const key of ['panel.idle', 'panel.empty']) {
      expect(text(key)).toContain('你的語料');
      expect(text(key)).not.toContain('同班老師');
      expect(getTeacherString('en', `corpus.${key}`)).toContain('your texts');
      expect(getTeacherString('en', `corpus.${key}`)).not.toContain('co-teachers');
    }
  });
});
