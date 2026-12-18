import { describe, expect, it } from 'vitest';
import { cleanCorpusQuery, collocateQuery } from './corpus';

describe('cleanCorpusQuery', () => {
  it('tidies a valid query', () => {
    expect(cleanCorpusQuery('  Apologize   FOR ')).toBe('Apologize FOR');
    expect(cleanCorpusQuery('don’t')).toBe('don’t');
  });
  it.each(['', '   ', '道歉', 'sorry 4 u', 'apologize!', 'a b c d e f', 'x'.repeat(61), "'", '-'])('rejects %j', (raw) => {
    expect(cleanCorpusQuery(raw)).toBeNull();
  });
});

describe('collocateQuery', () => {
  it('puts a word that comes before in front, and one that comes after behind', () => {
    expect(collocateQuery('apologize', 'sincerely', 'before')).toBe('sincerely apologize');
    expect(collocateQuery('apologize', 'for', 'after')).toBe('apologize for');
  });
  it('gives up when the phrase would pass five words', () => {
    expect(collocateQuery('a b c d e', 'f', 'after')).toBeNull();
  });
});
