export type EmailAnswerParts = {
  to: string;
  subject: string;
  body: string;
};

const TO_LINE = /^To:\s*(.*)$/i;
const SUBJECT_LINE = /^Subject:\s*(.*)$/i;

/** Detect structured email answers saved as To / Subject / blank line / body. */
export function looksLikeEmailAnswer(raw: string): boolean {
  const first = String(raw ?? '').split(/\r?\n/, 1)[0] ?? '';
  return TO_LINE.test(first);
}

export function parseEmailAnswer(raw: string): EmailAnswerParts {
  const text = String(raw ?? '');
  if (!looksLikeEmailAnswer(text)) {
    return { to: '', subject: '', body: text };
  }

  const lines = text.split(/\r?\n/);
  const to = lines[0]?.match(TO_LINE)?.[1] ?? '';
  let subject = '';
  let bodyStart = 1;
  if (lines.length >= 2 && SUBJECT_LINE.test(lines[1] ?? '')) {
    subject = lines[1].match(SUBJECT_LINE)?.[1] ?? '';
    bodyStart = 2;
    if (lines[bodyStart] === '') bodyStart += 1;
  }
  return {
    to,
    subject,
    body: lines.slice(bodyStart).join('\n'),
  };
}

export function serializeEmailAnswer(parts: EmailAnswerParts): string {
  const to = String(parts.to ?? '');
  const subject = String(parts.subject ?? '');
  const body = String(parts.body ?? '');
  if (!to.trim() && !subject.trim() && !body.trim()) return '';
  // Keep the field values exactly as typed. Trimming here makes a trailing
  // space disappear after every controlled-input re-render, so users cannot
  // enter a recipient or subject containing more than one word.
  return `To: ${to}\nSubject: ${subject}\n\n${body}`;
}

export function emailAnswerBody(raw: string): string {
  return parseEmailAnswer(raw).body;
}

export function hasEmailAnswerContent(raw: string | null | undefined): boolean {
  const parts = parseEmailAnswer(String(raw ?? ''));
  return Boolean(parts.to.trim() || parts.subject.trim() || parts.body.trim());
}
