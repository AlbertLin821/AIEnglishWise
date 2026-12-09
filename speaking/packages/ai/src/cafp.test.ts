import { describe, expect, it } from 'vitest';
import { CAFP_DIMENSIONS, parseCafp, roundCafp } from './cafp.js';
import { buildScorePrompt } from './schema.js';
const input = { transcript: 'I enjoy the library because it is quiet.', prompt: 'Describe a place.', taskType: 'IELTS_PART_2', locale: 'zh-TW' };
const fixture = () => ({ overall_evaluation: '內容清楚。', dimension_scores: CAFP_DIMENSIONS.map((dimension, index) => ({ dimension, score: [2, 2, 2, 3][index], comment: '符合題意。', evidence: 'I enjoy the library' })), revision_feedback: [], revision_exception: '本作答僅一句，沒有三項適當修改。' });
describe('CAFP scoring contract', () => {
  it('calculates four equally weighted dimensions and rounds midpoint upward', () => {
    const result = parseCafp(fixture(), input, 'test', 'model', 'prompt');
    expect(result.cafp?.unroundedMean).toBe(2.25); expect(result.cafp?.overall).toBe(2.5); expect(result.overall).toBe(50);
    expect(result.cafp?.audioAssessment).toBe('not_assessed'); expect(result.cafp).not.toHaveProperty('cefr');
  });
  it.each([1.25, 1.75, 2.25, 2.75, 3.25, 3.75, 4.25, 4.75])('rounds %s upward to the next half step', value => { expect(roundCafp(value)).toBe(value + 0.25); });
  it.each([0, 6, NaN, Infinity, -Infinity])('rejects invalid score %s', value => { expect(() => roundCafp(value)).toThrow(); });
  it('rejects duplicate, missing, unsupported and off-grid dimension scores', () => {
    for (const alter of [(r: ReturnType<typeof fixture>) => r.dimension_scores.pop(), (r: ReturnType<typeof fixture>) => { r.dimension_scores[1]!.dimension = 'complexity'; }, (r: ReturnType<typeof fixture>) => { r.dimension_scores[0]!.score = 2.25; }, (r: ReturnType<typeof fixture>) => { r.dimension_scores[0]!.score = NaN; }]) { const raw = fixture(); alter(raw); expect(() => parseCafp(raw, input, 'test', 'm', 'v')).toThrow(); }
  });
  it('rejects fabricated evidence and requires an exception when revisions are fewer than three', () => {
    const raw = fixture(); raw.dimension_scores[0]!.evidence = 'I hate the library'; expect(() => parseCafp(raw, input, 'test', 'm', 'v')).toThrow('absent');
    const second = fixture(); second.revision_exception = ''; expect(() => parseCafp(second, input, 'test', 'm', 'v')).toThrow('exception');
  });
  it('treats revision HTML as plain text and validates original quotes against student speech', () => {
    const raw = { ...fixture(), revision_feedback: [{ category: 'surface', dimension: 'accuracy', original: 'I enjoy the library', revised: '<img src=x onerror=alert(1)>', explanation: '測試文字。' }] };
    expect(parseCafp(raw, input, 'test', 'm', 'v').cafp?.revisions[0]?.revised).toContain('<img');
    raw.revision_feedback[0]!.original = 'Invented examiner text'; expect(() => parseCafp(raw, input, 'test', 'm', 'v')).toThrow('absent');
  });
  it('provides reading-specific criteria and never claims audio measurements from text', () => {
    const prompt = buildScorePrompt({ ...input, taskType: 'READ_ALOUD' }); expect(prompt).toContain('Do not penalize absence of original ideas'); expect(prompt).toContain('text only');
  });
  it('allows an explained deletion of quoted speech and rejects a missing replacement field', () => {
    const row = { category: 'surface', dimension: 'accuracy', original: 'it is quiet.', revised: '', explanation: '刪除重複的句子。' };
    const repeated = { ...input, transcript: 'it is quiet. it is quiet.' };
    const raw = { ...fixture(), dimension_scores: fixture().dimension_scores.map(d => ({ ...d, evidence: row.original })), revision_feedback: [row] };
    expect(parseCafp(raw, repeated, 'test', 'm', 'v').cafp?.revisions[0]).toMatchObject({ revised: '', occurrences: 2 });
    expect(() => parseCafp({ ...raw, revision_feedback: [{ ...row, revised: null }] }, repeated, 'test', 'm', 'v')).toThrow('revised');
  });
});
