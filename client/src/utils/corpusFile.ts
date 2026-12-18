/** Which supported file type a name is, by extension (any case), or null. */
export function corpusFileKind(name: string): 'txt' | 'docx' | null {
  const extension = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  return extension === 'txt' || extension === 'docx' ? extension : null;
}

/** Reads a .txt or .docx file as plain text. Other files throw Error('unsupported'). */
export async function readCorpusFile(file: File): Promise<string> {
  const kind = corpusFileKind(file.name);
  if (kind === 'txt') return file.text();
  if (kind === 'docx') {
    const mammoth = await import('mammoth/mammoth.browser');
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value || '';
  }
  throw new Error('unsupported');
}
