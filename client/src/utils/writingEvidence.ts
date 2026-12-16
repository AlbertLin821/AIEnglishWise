const evidenceField = /^(?:Evidence|證據|佐證|原文依據|原文證據|Dẫn chứng|Bằng chứng|Minh chứng)\s*[:：]\s*(.*)$/i;

function excerpt(answer: string, candidate: string) {
  const text = candidate.trim();
  if (!text) return '';
  if (answer.includes(text)) return text;
  const short = text.replace(/^(?:…+|\.{3,})\s*|\s*(?:…+|\.{3,})$/g, '');
  if (!short) return '';
  if (answer.includes(short)) return short;
  // Match typographic quote changes and whitespace, but display only the student's own characters.
  const normalize = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s/g, ' ');
  const start = normalize(answer).indexOf(normalize(short));
  return start < 0 ? '' : answer.slice(start, start + short.length);
}

export function verifiedExcerpts(answer: string, value: string) {
  const direct = excerpt(answer, value);
  if (direct) return [direct];
  const quotes = value.matchAll(/"([^"]+)"|“([^”]+)”|「([^」]+)」|『([^』]+)』/g);
  const matches = [...quotes].map(m => excerpt(answer, m[1] ?? m[2] ?? m[3] ?? m[4])).filter(Boolean);
  return [...new Set(matches)];
}

export function criterionEvidence(answer: string, lines: string[], alternatives: string[][]) {
  const fields = (rows: string[]) => rows.flatMap(row => {
    const field = row.match(evidenceField);
    return field ? [field[1]] : [];
  });
  const comments = lines.filter(line => !evidenceField.test(line));
  for (const source of [...alternatives, lines]) {
    const quotes = fields(source).flatMap(field => verifiedExcerpts(answer, field));
    if (quotes.length) return { comments, quotes, observations: [] };
  }
  return { comments, quotes: [], observations: fields(lines) };
}
