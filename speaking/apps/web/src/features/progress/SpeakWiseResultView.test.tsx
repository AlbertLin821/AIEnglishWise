import { beforeAll, describe, expect, it } from 'vitest';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { i18nOptions } from '@speakingwise/i18n';
import type { SpeakWiseResult } from '@speakingwise/shared';
import { SpeakWiseResultView } from './SpeakWiseResultView';

const i18n = createInstance();
beforeAll(async () => { await i18n.init({ ...i18nOptions, lng: 'zh-TW' }); });

function show(fields: Omit<SpeakWiseResult, 'version'>, guidanceOnly = false, teacher = false) {
  return renderToStaticMarkup(<I18nextProvider i18n={i18n}>
    <SpeakWiseResultView result={{ version: '3.0', ...fields }} guidanceOnly={guidanceOnly} teacher={teacher} />
  </I18nextProvider>);
}

describe('SpeakWise feedback', () => {
  it('displays an independent baseline with the four scores and quoted evidence', () => {
    const view = show({ status: 'scored', kind: 5, baseline: true, scores: { A: 1, B: 2, C: 3, D: 4 },
      evidence: { A: { quote: 'Many people agree', why_zh: '尚未說明理由' } } });
    expect(view).toContain('口說前測');
    expect(view).toContain('10 / 20');
    expect(view).toContain('Many people agree');
    expect(view).toContain('尚未說明理由');
    expect(view).not.toContain('本輪練習重點');
  });

  it('shows one focus before recording, with the previous self check only after submission', () => {
    const next: Omit<SpeakWiseResult, 'version'> = {
      status: 'ready', kind: 3, focus: 'B', level: 2, round: 2,
      student: { quote: 'I like it', hint_zh: '請連接句子', hint_en: 'Link your ideas.', cue_en: 'because' },
      selfCheck: { check_zh: '有回應對方嗎？', check_en: 'Did you respond?' },
    };
    const prompt = show(next, true);
    expect(prompt).not.toContain('B 語言複雜度');
    expect(prompt).not.toContain('L2');
    expect(show(next, false, true)).toContain('B 語言複雜度');
    expect(show(next, false, true)).toContain('L2');
    expect(prompt).toContain('because');
    expect(prompt).not.toContain('Did you respond?');
    expect(show(next)).toContain('Did you respond?');
    expect(show(next)).not.toContain('/ 20');
  });

  it('shows a baseline hint without requiring the teacher-only level, focus or scores', () => {
    const view = show({ status: 'ready', kind: 3,
      student: { quote: '', hint_zh: '請補充原因', hint_en: 'Give a reason.', cue_en: '' } }, true);
    expect(view).toContain('Give a reason.');
    expect(view).toContain('請補充原因');
    expect(view).not.toContain('undefined');
    expect(view).not.toContain('sw.');
    expect(view).not.toContain('重錄');
  });

  it('uses word differences for repetition without a four-axis score', () => {
    const view = show({ kind: 6, status: 'matched', match_percent: 50, reference_words: 6,
      errors: [
        { op: 'insert', after: 0, heard: 'oh' },
        { op: 'replace', position: 2, heard: 'sun', expected: 'son' },
        { op: 'omit', position: 6, expected: 'now' },
      ] });
    expect(view).toContain('50%');
    expect(view).toContain('開頭多讀');
    expect(view).toContain('第 2 詞不同');
    expect(view).toContain('第 6 詞漏讀');
    expect(view).toContain('son');
    expect(view).not.toContain('/ 20');
  });

  it.each(['review','retest'] as const)('never treats %s as zero', status => {
    const view = show({ kind: 4, status, reason_zh: '錄音有誤' });
    expect(view).toContain('錄音有誤');
    expect(view).not.toContain(' / 20');
    expect(view).not.toContain('0%');
  });
});
