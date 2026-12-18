import { afterEach, describe, expect, it, vi } from 'vitest';
import { readPracticeSource } from './practiceQuestionSource';

const pdf = vi.hoisted(() => ({
  getDocument: vi.fn(),
  GlobalWorkerOptions: { workerSrc: '' },
  PasswordException: class PasswordException extends Error {},
  OPS: { paintImageXObject: 85 },
}));
vi.mock('pdfjs-dist', () => pdf);

function documentFile() {
  // A PDF must never turn into a student-visible attachment based on its name.
  return new File(['%PDF-1.7'], 'photo.jpeg', { type: 'image/jpeg' });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('teacher practice source', () => {
  it('rejects empty, large and mislabelled input before decoding', async () => {
    await expect(readPracticeSource(new File([], 'empty.pdf'))).rejects.toThrow('fileSize');
    const large = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.png');
    await expect(readPracticeSource(large)).rejects.toThrow('fileSize');
    const fake = new File(['<svg/>'], 'photo.jpg', { type: 'image/jpeg' });
    await expect(readPracticeSource(fake)).rejects.toThrow('fileType');
    expect(pdf.getDocument).not.toHaveBeenCalled();
  });

  it('flattens and resizes an image, discards the original bytes and releases it', async () => {
    const photo = { width: 4000, height: 2000, close: vi.fn() };
    const ctx = { fillRect: vi.fn(), drawImage: vi.fn() };
    const canvas = { getContext: () => ctx, toDataURL: () => 'data:image/jpeg;base64,encoded' };
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(photo));
    vi.stubGlobal('document', { createElement: () => canvas });
    const webp = new File(['RIFF1234WEBPmetadata'], 'image.webp');
    expect(await readPracticeSource(webp)).toEqual({ images: ['data:image/jpeg;base64,encoded'] });
    expect(ctx.drawImage).toHaveBeenCalledWith(photo, 0, 0, 1600, 800);
    expect(photo.close).toHaveBeenCalledOnce();
  });

  it('reports password and page limits and releases each PDF worker', async () => {
    const destroy = vi.fn();
    pdf.getDocument.mockImplementationOnce(() => ({ promise: Promise.reject(new pdf.PasswordException()), destroy }));
    await expect(readPracticeSource(documentFile())).rejects.toThrow('pdfProtected');
    pdf.getDocument.mockReturnValueOnce({ promise: Promise.resolve({ numPages: 7 }), destroy });
    await expect(readPracticeSource(documentFile())).rejects.toThrow('pdfPages');
    expect(destroy).toHaveBeenCalledTimes(2);
  });

  it('keeps text-only pages as text and rejects overlong material instead of truncating', async () => {
    const cleanup = vi.fn();
    const getPage = async (n: number) => ({
      getTextContent: async () => ({ items: [{ str: n === 3 ? 'x'.repeat(16000) : 'page ' + n }] }),
      getOperatorList: async () => ({ fnArray: [] }),
      cleanup,
    });
    for (const numPages of [2, 3]) {
      pdf.getDocument.mockReturnValueOnce({ promise: Promise.resolve({ numPages, getPage }), destroy: vi.fn() });
    }
    expect(await readPracticeSource(documentFile())).toEqual({ isPdf: true, documentText: 'page 1\n\npage 2' });
    await expect(readPracticeSource(documentFile())).rejects.toThrow('materialSize');
    expect(cleanup).toHaveBeenCalledTimes(5);
  });
});
