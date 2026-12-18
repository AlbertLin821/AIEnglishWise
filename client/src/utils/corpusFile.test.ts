import { describe, expect, it } from 'vitest';
import { corpusFileKind, readCorpusFile } from './corpusFile';

describe('corpus file import', () => {
  it('recognises text and Word files by extension, whatever the case', () => {
    expect(corpusFileKind('essay.txt')).toBe('txt');
    expect(corpusFileKind('Essay.DOCX')).toBe('docx');
    expect(corpusFileKind('essay.doc')).toBeNull();
    expect(corpusFileKind('essay.pdf')).toBeNull();
    expect(corpusFileKind('essay')).toBeNull();
  });
  it('reads a text file as it is', async () => {
    expect(await readCorpusFile(new File(['Dear Ms. Chen,\nThank you.'], 'a.txt'))).toBe('Dear Ms. Chen,\nThank you.');
  });
  it('refuses other files', async () => {
    await expect(readCorpusFile(new File(['x'], 'a.pdf'))).rejects.toThrow('unsupported');
  });
});
