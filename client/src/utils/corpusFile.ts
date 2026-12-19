/** Which supported file type a name is, by extension (any case), or null. */
export function corpusFileKind(name: string): 'txt' | 'docx' | null {
  const extension = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  return extension === 'txt' || extension === 'docx' ? extension : null;
}

/** Decodes text file bytes: UTF-16 when a byte order mark (FF FE or FE FF) says so, UTF-8 otherwise. */
export function decodeTextBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}

/** Reads a .txt or .docx file as plain text. Other files throw Error('unsupported'). */
export async function readCorpusFile(file: File): Promise<string> {
  const kind = corpusFileKind(file.name);
  if (kind === 'txt') return decodeTextBytes(new Uint8Array(await file.arrayBuffer()));
  if (kind === 'docx') {
    const mammoth = await import('mammoth/mammoth.browser');
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value || '';
  }
  throw new Error('unsupported');
}
