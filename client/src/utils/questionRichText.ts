const UPLOAD_PATH = '/api/uploads';

/**
 * Inline images are stored with a root-relative src (e.g. `/api/uploads/...`)
 * so the content stays portable across environments. For display we prefix the
 * current API origin; for storage we strip it again.
 */
export function absolutizeUploadSrc(html: string, origin: string): string {
  if (!html || !origin) return html;
  return html
    .split(`src="${UPLOAD_PATH}`)
    .join(`src="${origin}${UPLOAD_PATH}`)
    .split(`src='${UPLOAD_PATH}`)
    .join(`src='${origin}${UPLOAD_PATH}`);
}

export function relativizeUploadSrc(html: string, origin: string): string {
  if (!html || !origin) return html;
  return html.split(`${origin}${UPLOAD_PATH}`).join(UPLOAD_PATH);
}

export function sanitizeQuestionHtml(html: string | null | undefined): string {
  const raw = String(html ?? '').trim();
  if (!raw) return '';
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed)[\s\S]*?>[\s\S]*?<\/\1>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .trim();
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BULLET_LINE_RE = /^\s*(?:[-*•●▪◦]|\d+[.)]|[０-９]+[．.）])\s+(.*)$/;

/** Split lines that pack several bullets on one line: "• a。 • b。 • c。" */
function expandInlineBulletLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .flatMap((line) => {
      const trimmed = line.trim();
      if (!trimmed) return [''];
      // Split before a bullet that follows sentence end / whitespace (keeps first bullet on line)
      const split = trimmed.split(/(?<=[。．.!？?；;])\s*(?=[•●▪◦]\s)/);
      if (split.length > 1) return split.map((part) => part.trim()).filter(Boolean);
      const dashSplit = trimmed.split(/(?<=[。．.!？?；;])\s*(?=[-*]\s+\S)/);
      if (dashSplit.length > 1) return dashSplit.map((part) => part.trim()).filter(Boolean);
      return [trimmed];
    });
}

/**
 * Convert teacher-entered plain text (or light HTML) into display HTML.
 * Lines that look like bullets become a real <ul> so items stack and align.
 */
export function structuredPlainTextToHtml(text: string | null | undefined): string {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  if (/<[a-z][\s\S]*>/i.test(raw)) {
    // Existing HTML may still contain one-line "• a • b" text nodes — leave as-is after sanitize,
    // but if the whole payload is essentially plain with optional wrapping tags, try softer path.
    const withoutTags = raw.replace(/<[^>]+>/g, '\n').replace(/&nbsp;/gi, ' ').trim();
    const looksLikePackedBullets =
      (withoutTags.match(/[•●▪◦]/g) ?? []).length >= 2 &&
      !/<(?:ul|ol|li)\b/i.test(raw);
    if (looksLikePackedBullets) {
      return structuredPlainTextToHtml(withoutTags);
    }
    return sanitizeQuestionHtml(raw);
  }

  const lines = expandInlineBulletLines(raw);
  const chunks: string[] = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length === 0) return;
    chunks.push(`<ul>${listItems.map((item) => `<li>${item}</li>`).join('')}</ul>`);
    listItems = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    const match = trimmed.match(BULLET_LINE_RE);
    if (match) {
      listItems.push(escapeHtmlText(match[1] ?? ''));
      continue;
    }
    flushList();
    chunks.push(`<p>${escapeHtmlText(trimmed)}</p>`);
  }
  flushList();
  return chunks.join('');
}

export function plainTextToQuestionHtml(text: string | null | undefined): string {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  const escaped = escapeHtmlText(raw);
  return escaped
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function questionHtmlToPlainText(html: string | null | undefined): string {
  const sanitized = sanitizeQuestionHtml(html);
  if (!sanitized) return '';
  return sanitized
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|blockquote|li)>/gi, '\n')
    .replace(/<li>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
