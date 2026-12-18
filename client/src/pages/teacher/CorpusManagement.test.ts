import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CorpusList, type CorpusListState } from './CorpusManagement';
import { getTeacherString } from '../../i18n/teacherMessages';

const text = (key: string, vars?: Record<string, string | number>) => getTeacherString('zh-TW', `corpus.${key}`, vars);
const view = (state: CorpusListState) => renderToStaticMarkup(React.createElement(CorpusList, { state, text,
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
  });
  it('invites the first upload when the corpus is empty', () => {
    const html = view({ status: 'ready', totals: { documents: 0, words: 0 }, categories: [], documents: [] });
    expect(html).toContain(text('emptyTitle'));
    expect(html).toContain(text('add'));
    expect(html).not.toContain('<table');
  });
  it('shows loading and error states', () => {
    expect(view({ status: 'loading' })).toContain('role="status"');
    const error = view({ status: 'error' });
    expect(error).toContain('role="alert"');
    expect(error).toContain(text('retry'));
  });
});

describe('corpus page strings', () => {
  it('exist in both languages without an em dash', () => {
    const keys = ['title', 'add', 'edit', 'delete', 'retry', 'emptyTitle', 'emptyBody', 'fieldTitle', 'fieldCategory', 'fieldContent',
      'chooseFile', 'fileUnsupported', 'tooLong', 'noSentences', 'saved', 'deleteConfirm', 'trialTitle', 'trialHelp', 'colTitle', 'colCategory',
      'colWords', 'colSentences', 'colUpdated', 'totals', 'loadError', 'saveError',
      // every field of CorpusLabels
      'panel.title', 'panel.placeholder', 'panel.search', 'panel.close', 'panel.before', 'panel.after', 'panel.collocates',
      'panel.examples', 'panel.examplesCapped', 'panel.empty', 'panel.invalid', 'panel.error', 'panel.retry', 'panel.loading',
      'panel.idle', 'panel.noNeighbours'];
    for (const locale of ['zh-TW', 'en'] as const)
      for (const key of keys) {
        const value = getTeacherString(locale, `corpus.${key}`, { count: 2, words: 10, sentences: 3, title: 'T', limit: '300,000', shown: 5, total: 9 });
        expect(value.trim()).not.toBe('');
        expect(value).not.toBe(`corpus.${key}`);
        expect(value).not.toContain('—');
      }
  });
});
