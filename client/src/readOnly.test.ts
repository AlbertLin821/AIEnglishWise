import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ExamCardActions } from './pages/student/ExamCardActions';
import { ReadOnlyBanner } from './readOnly';
import { isWritingReadOnly, readOnlyAwareError, readOnlyMessage } from './readOnlyAccess';

const NOTICE = '這個平台目前只能查看過去的作答與成績，無法開始新的練習或測驗。';
const t = (path: string) => path;
const noop = () => undefined;
const exam = (sessionStatus: string, kind = 'exam') => ({ id: 1, kind, sessionStatus, canStartNewRun: true });

describe('Writing read-only (history only)', () => {
  it('is read-only only when Writing is a history platform and not enabled', () => {
    expect(isWritingReadOnly({ platforms: ['speaking'], historyPlatforms: ['writing'], role: 'STUDENT' })).toBe(true);
    expect(isWritingReadOnly({ platforms: ['writing'], historyPlatforms: [], role: 'STUDENT' })).toBe(false);
    expect(isWritingReadOnly(null)).toBe(false);
  });

  it('renders the banner only when read-only', () => {
    expect(renderToStaticMarkup(createElement(ReadOnlyBanner, { readOnly: true, locale: 'zh-TW' }))).toContain(NOTICE);
    expect(renderToStaticMarkup(createElement(ReadOnlyBanner, { readOnly: false, locale: 'zh-TW' }))).toBe('');
    expect(readOnlyMessage('en')).not.toContain('—');
  });

  it('disables start and practice buttons when read-only, keeps results viewable', () => {
    const props = { t, locale: 'zh-TW', onStartExam: noop, onStartPractice: noop, onViewResult: noop, onNewRun: noop };
    const start = renderToStaticMarkup(createElement(ExamCardActions, { ...props, exam: exam('not_started'), readOnly: true }));
    expect(start).toMatch(/<button[^>]*disabled/);
    const practice = renderToStaticMarkup(createElement(ExamCardActions, { ...props, exam: exam('not_started', 'practice'), readOnly: true }));
    expect(practice).toMatch(/<button[^>]*disabled/);
    const done = renderToStaticMarkup(createElement(ExamCardActions, { ...props, exam: exam('graded'), readOnly: true }));
    expect(done).toContain('exams.done');
    expect(done).not.toContain('再作答一次');
    const open = renderToStaticMarkup(createElement(ExamCardActions, { ...props, exam: exam('not_started'), readOnly: false }));
    expect(open).not.toMatch(/disabled/);
  });

  it('maps 403 PLATFORM_READ_ONLY to the read-only message', () => {
    const err = { response: { status: 403, data: { code: 'PLATFORM_READ_ONLY', message: 'This platform is read-only for your account' } } };
    expect(readOnlyAwareError(err).response.data.message).toBe(NOTICE);
    const other = { response: { status: 403, data: { code: 'X', message: 'no' } } };
    expect(readOnlyAwareError(other).response.data.message).toBe('no');
  });
});
