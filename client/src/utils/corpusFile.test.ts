import { describe, expect, it } from 'vitest';
import { corpusFileKind, decodeTextBytes, readCorpusFile } from './corpusFile';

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
  it('decodes UTF-16 text with a byte order mark, and UTF-8 otherwise', () => {
    // "Hi.\n" in UTF-16LE after the FF FE mark, as Windows Notepad saves "Unicode" files.
    expect(decodeTextBytes(new Uint8Array([0xff, 0xfe, 0x48, 0x00, 0x69, 0x00, 0x2e, 0x00, 0x0a, 0x00]))).toBe('Hi.\n');
    expect(decodeTextBytes(new Uint8Array([0xfe, 0xff, 0x00, 0x48, 0x00, 0x69]))).toBe('Hi');
    expect(decodeTextBytes(new TextEncoder().encode('Caf\u00e9.'))).toBe('Caf\u00e9.');
  });
  it('refuses other files', async () => {
    await expect(readCorpusFile(new File(['x'], 'a.pdf'))).rejects.toThrow('unsupported');
  });
});
