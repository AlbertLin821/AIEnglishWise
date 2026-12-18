import { describe, expect, it } from 'vitest';
import { compareShadowing } from './shadowing.js';

describe('compareShadowing', () => {
  it('marks every word heard when the transcript matches, ignoring case and punctuation', () => {
    const result = compareShadowing('Good morning, everyone.', 'good morning everyone');
    expect(result.words.every(word => word.heard)).toBe(true);
    expect(result.words.map(word => word.text)).toEqual(['Good', 'morning,', 'everyone.']);
    expect(result).toMatchObject({ heardCount: 3, total: 3 });
  });

  it('marks missed and misheard words in order', () => {
    const result = compareShadowing('I usually walk to the library', 'I usually work to library');
    expect(result.words.filter(word => !word.heard).map(word => word.text)).toEqual(['walk', 'the']);
    expect(result.heardCount).toBe(4);
  });

  it('does not count a word twice or out of order', () => {
    const result = compareShadowing('the cat saw the dog', 'the dog');
    expect(result.words.map(word => word.heard)).toEqual([true, false, false, false, true]);
  });

  it('treats curly and straight apostrophes alike and handles an empty transcript', () => {
    expect(compareShadowing("It's fine", 'It’s fine').heardCount).toBe(2);
    expect(compareShadowing('Hello there', '')).toMatchObject({ heardCount: 0, total: 2 });
  });
});
