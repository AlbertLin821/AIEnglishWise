import { Prisma } from '@prisma/client';
import sanitizeHtml, { type IOptions, simpleTransform } from 'sanitize-html';

export type QuestionHint = {
  level: number;
  title?: string;
  contentHtml?: string;
};

export type QuestionContentMeta = {
  hints?: QuestionHint[];
  suggestedWordCount?: string;
  writingPointsHtml?: string;
  directionsHtml?: string;
  emailTo?: string;
  emailSubject?: string;
  student1Name?: string;
  student1ResponseHtml?: string;
  student2Name?: string;
  student2ResponseHtml?: string;
  editor?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isTiptapDoc(value: unknown): boolean {
  return isRecord(value) && value.type === 'doc';
}

function sanitizeHintHtml(input: string | null | undefined): string | undefined {
  const cleaned = sanitizeQuestionHtml(input);
  return cleaned ?? undefined;
}

export function parseQuestionContentMeta(contentJson: unknown): QuestionContentMeta {
  if (!isRecord(contentJson)) {
    return {};
  }
  if (isTiptapDoc(contentJson)) {
    return { editor: contentJson };
  }
  const hints = Array.isArray(contentJson.hints)
    ? contentJson.hints
        .map((row) => {
          if (!isRecord(row)) return null;
          const level = Number(row.level);
          if (!Number.isFinite(level) || level < 1 || level > 3) return null;
          const contentHtml = sanitizeHintHtml(
            row.contentHtml != null ? String(row.contentHtml) : undefined,
          );
          if (!contentHtml) return null;
          const hint: QuestionHint = {
            level,
            title: row.title != null ? String(row.title).slice(0, 80) : undefined,
            contentHtml,
          };
          return hint;
        })
        .filter((row): row is QuestionHint => row !== null)
    : undefined;
  const pickHtml = (key: string) => {
    const value = contentJson[key];
    if (value == null) return undefined;
    return sanitizeHintHtml(String(value));
  };
  const pickText = (key: string, maxLen = 200) => {
    const value = contentJson[key];
    if (value == null) return undefined;
    const trimmed = String(value).trim();
    return trimmed ? trimmed.slice(0, maxLen) : undefined;
  };
  return {
    hints,
    suggestedWordCount:
      contentJson.suggestedWordCount != null
        ? String(contentJson.suggestedWordCount).slice(0, 40)
        : undefined,
    writingPointsHtml: pickHtml('writingPointsHtml'),
    directionsHtml: pickHtml('directionsHtml'),
    emailTo: pickText('emailTo'),
    emailSubject: pickText('emailSubject', 300),
    student1Name: pickText('student1Name', 80),
    student1ResponseHtml: pickHtml('student1ResponseHtml'),
    student2Name: pickText('student2Name', 80),
    student2ResponseHtml: pickHtml('student2ResponseHtml'),
    editor: contentJson.editor,
  };
}

export function mergeQuestionContentMeta(
  contentJson: unknown,
  meta: Partial<
    Pick<
      QuestionContentMeta,
      | 'hints'
      | 'suggestedWordCount'
      | 'writingPointsHtml'
      | 'directionsHtml'
      | 'emailTo'
      | 'emailSubject'
      | 'student1Name'
      | 'student1ResponseHtml'
      | 'student2Name'
      | 'student2ResponseHtml'
    >
  >,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  const base = parseQuestionContentMeta(contentJson);
  const editor = base.editor ?? (isTiptapDoc(contentJson) ? contentJson : undefined);
  const hints = meta.hints ?? base.hints;
  const suggestedWordCount = meta.suggestedWordCount ?? base.suggestedWordCount;
  const writingPointsHtml = meta.writingPointsHtml ?? base.writingPointsHtml;
  const directionsHtml = meta.directionsHtml ?? base.directionsHtml;
  const emailTo = meta.emailTo ?? base.emailTo;
  const emailSubject = meta.emailSubject ?? base.emailSubject;
  const student1Name = meta.student1Name ?? base.student1Name;
  const student1ResponseHtml = meta.student1ResponseHtml ?? base.student1ResponseHtml;
  const student2Name = meta.student2Name ?? base.student2Name;
  const student2ResponseHtml = meta.student2ResponseHtml ?? base.student2ResponseHtml;
  const next: QuestionContentMeta = {};
  if (editor !== undefined) next.editor = editor;
  if (hints && hints.length > 0) next.hints = hints;
  if (suggestedWordCount) next.suggestedWordCount = suggestedWordCount;
  if (writingPointsHtml) next.writingPointsHtml = writingPointsHtml;
  if (directionsHtml) next.directionsHtml = directionsHtml;
  if (emailTo) next.emailTo = emailTo;
  if (emailSubject) next.emailSubject = emailSubject;
  if (student1Name) next.student1Name = student1Name;
  if (student1ResponseHtml) next.student1ResponseHtml = student1ResponseHtml;
  if (student2Name) next.student2Name = student2Name;
  if (student2ResponseHtml) next.student2ResponseHtml = student2ResponseHtml;
  if (Object.keys(next).length === 0) return Prisma.DbNull;
  const hasMetaOnly =
    !next.hints &&
    !next.suggestedWordCount &&
    !next.writingPointsHtml &&
    !next.directionsHtml &&
    !next.emailTo &&
    !next.emailSubject &&
    !next.student1Name &&
    !next.student1ResponseHtml &&
    !next.student2Name &&
    !next.student2ResponseHtml;
  if (editor !== undefined && hasMetaOnly) {
    return editor as Prisma.InputJsonValue;
  }
  return next as Prisma.InputJsonValue;
}

const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'u',
  's',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'hr',
  'a',
  'img',
];

const ALLOWED_ATTRIBUTES: NonNullable<IOptions['allowedAttributes']> = {
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'title'],
  '*': ['class'],
};

function normalizeQuestionContentJson(
  input: unknown,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (input === undefined) return undefined;
  if (input === null) return Prisma.DbNull;
  try {
    return JSON.parse(JSON.stringify(input)) as Prisma.InputJsonValue;
  } catch {
    return undefined;
  }
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export function sanitizeQuestionHtml(input: string | null | undefined): string | null {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  const cleaned = sanitizeHtml(raw, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    transformTags: {
      a: simpleTransform('a', {
        rel: 'noopener noreferrer',
        target: '_blank',
      }),
    },
  }).trim();
  return cleaned || null;
}

export function richQuestionHtmlToPlainText(input: string | null | undefined): string {
  const sanitized = sanitizeQuestionHtml(input);
  if (!sanitized) return '';
  return decodeBasicEntities(
    sanitized
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h1|h2|h3|blockquote|li)>/gi, '\n')
      .replace(/<li>/gi, '• ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim(),
  );
}

export function plainTextQuestionToHtml(input: string | null | undefined): string | null {
  const text = String(input ?? '').trim();
  if (!text) return null;
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  return escaped
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function normalizeQuestionContent(data: {
  content?: string | null;
  contentHtml?: string | null;
  contentJson?: unknown;
}) {
  const normalizedHtml =
    sanitizeQuestionHtml(data.contentHtml) ??
    plainTextQuestionToHtml(data.content) ??
    null;
  const normalizedText =
    richQuestionHtmlToPlainText(normalizedHtml) ||
    String(data.content ?? '').trim();
  const normalizedJson = normalizeQuestionContentJson(data.contentJson);
  return {
    content: normalizedText || null,
    contentHtml: normalizedHtml,
    ...(normalizedJson !== undefined ? { contentJson: normalizedJson } : {}),
  };
}
