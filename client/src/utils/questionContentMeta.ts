import { readScaffolds, type Scaffolds } from './practiceScaffolds';

export type QuestionHint = {
  level: number;
  title?: string;
  contentHtml?: string;
};

export type QuestionContentMeta = {
  hints?: QuestionHint[];
  /** Practice-set scaffolds, one per criterion; shown only when that criterion scored low. */
  scaffolds?: Scaffolds;
  suggestedWordCount?: string;
  /** 寫作重點（docx：Key Points / 寫作重點；Email：Task Instructions / 題目要求） */
  writingPointsHtml?: string;
  /** 作答說明（docx：Directions） */
  directionsHtml?: string;
  /** Email 收件人（docx：To / 收件人） */
  emailTo?: string;
  /** Email 主旨（docx：Subject / 主旨） */
  emailSubject?: string;
  /** 學術討論：學生一姓名 */
  student1Name?: string;
  /** 學術討論：學生一回覆 */
  student1ResponseHtml?: string;
  /** 學術討論：學生二姓名 */
  student2Name?: string;
  /** 學術討論：學生二回覆 */
  student2ResponseHtml?: string;
  editor?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isTiptapDoc(value: unknown): boolean {
  return isRecord(value) && value.type === 'doc';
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
          if (!Number.isSafeInteger(level) || level < 1) return null;
          const contentHtml = row.contentHtml != null ? String(row.contentHtml) : undefined;
          if (!contentHtml) return null;
          const hint: QuestionHint = {
            level,
            title: row.title != null ? String(row.title) : undefined,
            contentHtml,
          };
          return hint;
        })
        .filter((row): row is QuestionHint => row !== null)
    : undefined;
  const pickHtml = (key: string) => {
    const value = contentJson[key];
    return value != null ? String(value) : undefined;
  };
  const pickText = (key: string, maxLen = 200) => {
    const value = contentJson[key];
    return value != null ? String(value).trim().slice(0, maxLen) : undefined;
  };
  const scaffolds = readScaffolds(contentJson.scaffolds);
  return {
    hints,
    scaffolds: Object.keys(scaffolds).length ? scaffolds : undefined,
    suggestedWordCount:
      contentJson.suggestedWordCount != null
        ? String(contentJson.suggestedWordCount)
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
      | 'scaffolds'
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
): unknown {
  const base = parseQuestionContentMeta(contentJson);
  const editor = base.editor ?? (isTiptapDoc(contentJson) ? contentJson : undefined);
  const hints = meta.hints ?? base.hints;
  const scaffolds = meta.scaffolds ?? base.scaffolds;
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
  if (scaffolds && Object.keys(scaffolds).length > 0) next.scaffolds = scaffolds;
  if (suggestedWordCount) next.suggestedWordCount = suggestedWordCount;
  if (writingPointsHtml?.trim()) next.writingPointsHtml = writingPointsHtml.trim();
  if (directionsHtml?.trim()) next.directionsHtml = directionsHtml.trim();
  if (emailTo?.trim()) next.emailTo = emailTo.trim();
  if (emailSubject?.trim()) next.emailSubject = emailSubject.trim();
  if (student1Name?.trim()) next.student1Name = student1Name.trim();
  if (student1ResponseHtml?.trim()) next.student1ResponseHtml = student1ResponseHtml.trim();
  if (student2Name?.trim()) next.student2Name = student2Name.trim();
  if (student2ResponseHtml?.trim()) next.student2ResponseHtml = student2ResponseHtml.trim();
  if (Object.keys(next).length === 0) return null;
  const hasMetaOnly =
    !next.hints &&
    !next.scaffolds &&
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
    return editor;
  }
  return next;
}

export function getHintByLevel(contentJson: unknown, level: number): QuestionHint | null {
  const meta = parseQuestionContentMeta(contentJson);
  return meta.hints?.find((hint) => hint.level === level) ?? null;
}
