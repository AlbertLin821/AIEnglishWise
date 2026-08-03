import React from 'react';

/**
 * AI feedback uses <u>...</u> only as a marking convention. Render that one
 * tag explicitly while keeping every other part as escaped React text.
 */
export function renderAiFeedbackMarkup(text: string): React.ReactNode[] {
  const raw = String(text ?? '').replace(
    /&lt;\s*(\/?)\s*u\s*&gt;/gi,
    (_match, slash: string) => `<${slash}u>`,
  );
  if (!raw) return [];

  const nodes: React.ReactNode[] = [];
  const pattern = /<u\s*>([\s\S]*?)<\/u\s*>/gi;
  const removeRawUnderlineTags = (value: string) => value.replace(/<\/?u\s*>/gi, '');
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(removeRawUnderlineTags(raw.slice(lastIndex, match.index)));
    }
    nodes.push(<u key={`u-${key++}`}>{removeRawUnderlineTags(match[1])}</u>);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    nodes.push(removeRawUnderlineTags(raw.slice(lastIndex)));
  }
  return nodes;
}
