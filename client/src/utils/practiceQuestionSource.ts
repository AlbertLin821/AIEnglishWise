type PracticeSource = { documentText?: string; images?: string[]; isPdf?: boolean };
const maxSide = 1600;
const maxPages = 6;
const maxText = 16000;

function jpeg(canvas: HTMLCanvasElement) {
  const data = canvas.toDataURL('image/jpeg', 0.85);
  if (!data.startsWith('data:image/jpeg;base64,')) throw new Error('readFailed');
  return data;
}

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

async function readPhoto(file: File): Promise<PracticeSource> {
  const photo = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSide / Math.max(photo.width, photo.height));
    const canvas = newCanvas(photo.width * scale, photo.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('readFailed');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    return { images: [jpeg(canvas)] };
  } finally {
    photo.close();
  }
}

async function readPdf(file: File): Promise<PracticeSource> {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    maxImageSize: 32_000_000,
    isOffscreenCanvasSupported: false,
    stopAtErrors: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > maxPages) throw new Error('pdfPages');
    const images: string[] = [];
    let documentText = '';
    let bytes = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      try {
        const { items } = await page.getTextContent();
        const text = items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
        if (text) documentText += (documentText ? '\n\n' : '') + text;
        if (documentText.length > maxText) throw new Error('materialSize');

        // Keep plain text PDFs usable on text-only models. Preserve diagrams and scans.
        const ops = await page.getOperatorList();
        const visual = ops.fnArray.some(op =>
          op === pdf.OPS.paintImageXObject || op === pdf.OPS.paintInlineImageXObject ||
          op === pdf.OPS.paintImageMaskXObject || op === pdf.OPS.constructPath);
        if (!text || visual) {
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: maxSide / Math.max(base.width, base.height) });
          const canvas = newCanvas(viewport.width, viewport.height);
          try {
            await page.render({ canvas, viewport }).promise;
            const image = jpeg(canvas);
            bytes += (image.length - 'data:image/jpeg;base64,'.length) * 0.75;
            if (bytes > 6 * 1024 * 1024) throw new Error('materialSize');
            images.push(image);
          } finally {
            canvas.width = canvas.height = 0;
          }
        }
      } finally {
        page.cleanup();
      }
    }
    return { isPdf: true, ...(documentText && { documentText }), ...(images.length && { images }) };
  } catch (error) {
    if (error instanceof pdf.PasswordException) throw new Error('pdfProtected');
    throw error;
  } finally {
    await task.destroy();
  }
}

export async function readPracticeSource(file: File): Promise<PracticeSource> {
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('fileSize');
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer().catch(() => {
    throw new Error('readFailed');
  }));
  const matches = (signature: string, offset = 0) =>
    [...signature].every((char, index) => head[index + offset] === char.charCodeAt(0));
  const isPdf = matches('%PDF-');
  const isPhoto = matches('\xff\xd8\xff') || matches('\x89PNG\r\n\x1a\n') ||
    (matches('RIFF') && matches('WEBP', 8));
  if (!isPdf && !isPhoto) throw new Error('fileType');
  try {
    return await (isPdf ? readPdf(file) : readPhoto(file));
  } catch (error) {
    if (error instanceof Error && ['pdfProtected', 'pdfPages', 'materialSize'].includes(error.message)) throw error;
    throw new Error('readFailed');
  }
}
