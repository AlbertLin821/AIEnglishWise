import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CorpusSearchPanel, { CorpusResultView } from './CorpusSearchPanel';
import type { CorpusLabels, CorpusPanelState } from '../utils/corpus';

const labels: CorpusLabels = { title: 'Corpus', placeholder: 'Type a word', search: 'Search', close: 'Close', before: 'Before', after: 'After',
  collocates: 'Common neighbours', examples: (shown, total, capped) => `${shown}/${capped ? '1000+' : total}`, empty: 'EMPTY', invalid: 'INVALID',
  error: 'ERROR', retry: 'Retry', loading: 'LOADING', idle: 'IDLE', noNeighbours: 'NONE', unavailable: 'UNAVAILABLE' };
const view = (state: CorpusPanelState) => renderToStaticMarkup(React.createElement(CorpusResultView, { state, labels, onPick: () => undefined, onRetry: () => undefined }));
const done = (over = {}): CorpusPanelState => ({ status: 'done', result: { query: 'apologize', total: 2, capped: false,
  before: [{ word: 'sincerely', count: 1 }], after: [{ word: 'for', count: 2 }],
  lines: [{ left: 'I sincerely', match: 'apologize', right: 'for the delay.', title: 'Email <A>' }], ...over } });

describe('CorpusResultView', () => {
  it('shows neighbours as buttons with counts and each example with its source', () => {
    const html = view(done());
    expect(html).toContain('Common neighbours');
    expect(html).toMatch(/<button[^>]*>sincerely<\/button>|<button[^>]*>sincerely\s*<span/);
    expect(html).toContain('for');
    expect(html).toContain('2');
    expect(html).toContain('<mark');
    expect(html).toContain('apologize');
    expect(html).toContain('Email &lt;A&gt;');
    expect(html).toContain('1/2');
  });
  it('says when the count was capped', () => {
    expect(view(done({ total: 1000, capped: true }))).toContain('1/1000+');
  });
  it('shows a placeholder instead of an empty neighbour list', () => {
    expect(view(done({ before: [] }))).toContain('NONE');
  });
  it.each([
    [{ status: 'idle' }, 'IDLE'], [{ status: 'loading', query: 'x' }, 'LOADING'], [{ status: 'invalid' }, 'INVALID'],
    [{ status: 'done', result: { query: 'x', total: 0, capped: false, before: [], after: [], lines: [] } }, 'EMPTY'],
  ] as [CorpusPanelState, string][])('covers the %j state', (state, text) => {
    expect(view(state)).toContain(text);
  });
  it('offers a retry after an error and announces loading politely', () => {
    const error = view({ status: 'error', query: 'x' });
    expect(error).toContain('role="alert"');
    expect(error).toContain('Retry');
    expect(view({ status: 'loading', query: 'x' })).toContain('role="status"');
  });
  it('says the corpus is unavailable with no retry button', () => {
    const html = view({ status: 'unavailable' });
    expect(html).toContain('UNAVAILABLE');
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Retry');
    expect(html).not.toContain('<button');
  });
});

describe('CorpusSearchPanel', () => {
  it('renders a labelled search box, the query limit and a close button', () => {
    const html = renderToStaticMarkup(React.createElement(CorpusSearchPanel, { search: async () => { throw new Error('unused'); }, labels, onClose: () => undefined, initialQuery: 'apologize' }));
    expect(html).toMatch(/maxlength="60"/i);
    expect(html).toContain('value="apologize"');
    expect(html).toContain('aria-label="Close"');
    expect(html).toContain('Search');
    expect(html).toContain('IDLE');
  });
  it('leaves out the close button when there is nothing to close', () => {
    expect(renderToStaticMarkup(React.createElement(CorpusSearchPanel, { search: async () => { throw new Error('unused'); }, labels }))).not.toContain('aria-label="Close"');
  });
});
