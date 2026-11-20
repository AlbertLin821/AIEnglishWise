import { describe, expect, it } from 'vitest';
import { writingVersionDiff, paragraphMoves } from './writingVersionDiff';

describe('writing version diff', () => {
  it('keeps both source texts reconstructable and distinguishes punctuation from word changes', () => {
    for (const level of ['word', 'sentence', 'paragraph'] as const) {
      const before = 'I likes tea.\n\n第一段。', after = 'I like tea!\n\n第一段。\n\nNew ending.';
      const diff = writingVersionDiff(before, after, level)!;
      expect(diff.parts.filter(part => part.kind !== 'added').map(part => part.text).join('')).toBe(before);
      expect(diff.parts.filter(part => part.kind !== 'removed').map(part => part.text).join('')).toBe(after);
    }
    expect(writingVersionDiff('Hello.', 'Hello!')).toMatchObject({ added: 0, removed: 0, ratio: 0 });
  });
  it('defines empty and complete replacement ratios without dividing by zero', () => {
    expect(writingVersionDiff('', '')?.ratio).toBe(0);
    expect(writingVersionDiff('', 'New text')?.ratio).toBe(100);
    expect(writingVersionDiff('Old text', '')?.ratio).toBe(100);
    expect(writingVersionDiff('Old', 'New')?.ratio).toBe(100);
    expect(writingVersionDiff('I likes tea.', 'I like tea.')).toMatchObject({ added: 1, removed: 1, ratio: 33.3 });
  });
  it('matches repeated paragraphs once and identifies their changed positions separately', () => {
    expect(paragraphMoves('First.\n\nSecond.', 'Second.\n\nFirst.')).toEqual([{ from: 1, to: 2, text: 'First.' }, { from: 2, to: 1, text: 'Second.' }]);
    expect(paragraphMoves('First.\n\nSecond.', 'New.\n\nFirst.\n\nSecond.')).toEqual([]);
    expect(paragraphMoves('Same\n\nSame', 'Same')).toEqual([]);
  });
  it('bounds expensive word comparisons while leaving full source text available to callers', () => {
    expect(writingVersionDiff('old '.repeat(2000), 'new '.repeat(2000))).toBeNull();
  });
});
