import {
  formatBilingualAiFeedback,
  stripEmbeddedOverallFeedback,
  stripPromptPlaceholders,
} from './aiFeedbackLocale';

export type WritingFeedbackSection = {
  order: number;
  title: string;
  body: string;
};

export type ParsedWritingFeedback = {
  quotedAnswer?: string;
  scoreLine?: string;
  cefrLevel?: string;
  sections: WritingFeedbackSection[];
};

function normalizeFeedbackInput(feedback: string | null | undefined): string {
  const raw = stripPromptPlaceholders(stripEmbeddedOverallFeedback(String(feedback ?? '')));
  return formatBilingualAiFeedback(raw);
}

const DIMENSION_TITLES = [
  'Task Completion (TC)',
  'Coherence and Cohesion (CC)',
  'Lexical Resource (LR)',
  'Grammatical Range and Accuracy (GRA)',
] as const;

function parseDimensionSections(body: string): WritingFeedbackSection[] {
  const sections: WritingFeedbackSection[] = [];
  const pattern =
    /(?:^|\n)\s*(Task Completion\s*\(TC\)|Coherence and Cohesion\s*\(CC\)|Lexical Resource\s*\(LR\)|Grammatical Range and Accuracy\s*\(GRA\))\s*\n([\s\S]*?)(?=(?:\n\s*(?:Task Completion\s*\(TC\)|Coherence and Cohesion\s*\(CC\)|Lexical Resource\s*\(LR\)|Grammatical Range and Accuracy\s*\(GRA\))\s*\n)|$)/gi;
  let match: RegExpExecArray | null;
  let order = 1;
  while ((match = pattern.exec(body)) !== null) {
    const title = match[1].replace(/\s+/g, ' ').trim();
    const sectionBody = match[2].trim();
    if (!sectionBody) continue;
    sections.push({ order: order++, title, body: sectionBody });
  }
  return sections;
}

function parseLegacyOrganizationFeedback(normalized: string): ParsedWritingFeedback | null {
  const hasStructure =
    /Student Answer:/i.test(normalized) &&
    (/Feedback\s*評語/i.test(normalized) || /^\s*1\.\s+Organization/im.test(normalized));
  if (!hasStructure) return null;

  const quotedAnswerMatch = normalized.match(
    /Student Answer:\s*([\s\S]*?)(?=\n\s*Score:|\n\s*CEFR\s*[=:]|\n\s*Feedback\s*(?:評語)?\s*:|$)/i,
  );
  const scoreMatch = normalized.match(/\n\s*Score:\s*([^\n]+)/i);
  const cefrMatch = normalized.match(/\n\s*CEFR\s*[=:]\s*([^\n]+)/i);
  const feedbackHeaderMatch = normalized.match(/Feedback\s*(?:評語)?\s*:\s*([\s\S]*)$/i);
  const feedbackBody = feedbackHeaderMatch?.[1]?.trim() ?? '';

  const sections: WritingFeedbackSection[] = [];
  if (feedbackBody) {
    const parts = feedbackBody.split(/(?=^\s*\d+\.\s+)/m).filter(Boolean);
    for (const part of parts) {
      const headerMatch = part.match(/^\s*(\d+)\.\s+(.+?)(?:\n|$)([\s\S]*)$/);
      if (!headerMatch) continue;
      const body = headerMatch[3].trim();
      if (!body) continue;
      sections.push({
        order: Number(headerMatch[1]),
        title: headerMatch[2].trim(),
        body,
      });
    }
  }

  if (sections.length === 0) return null;

  return {
    quotedAnswer: quotedAnswerMatch?.[1]?.trim(),
    scoreLine: scoreMatch?.[1]?.trim(),
    cefrLevel: cefrMatch?.[1]?.trim(),
    sections,
  };
}

function parseTcCcLrGraAssessment(normalized: string): ParsedWritingFeedback | null {
  const isScoreFormat =
    /Overall Writing Score:/i.test(normalized) ||
    /Dimension Scores/i.test(normalized) ||
    /Writing Assessment/i.test(normalized);
  const isRevisionFormat = /AI Revision Feedback/i.test(normalized);
  if (!isScoreFormat && !isRevisionFormat) return null;

  const cefrMatch = normalized.match(/CEFR Level:\s*([^\n]+)/i);
  const scoreMatch = normalized.match(/Overall Writing Score:\s*([^\n]+)/i);

  const revisionBlockMatch = normalized.match(
    /(?:Revision Suggestions|AI Revision Feedback)\s*([\s\S]*?)(?=\n\s*Critical Rules|\n\s*Revision Reminder|$)/i,
  );
  const block = revisionBlockMatch?.[1]?.trim() ?? normalized;
  const sections = parseDimensionSections(block);
  if (sections.length === 0) return null;

  return {
    scoreLine: scoreMatch?.[1]?.trim(),
    cefrLevel: cefrMatch?.[1]?.trim(),
    sections,
  };
}

export function parseStructuredWritingFeedback(
  feedback: string | null | undefined,
): ParsedWritingFeedback | null {
  const normalized = normalizeFeedbackInput(feedback);
  if (!normalized) return null;

  return parseTcCcLrGraAssessment(normalized) ?? parseLegacyOrganizationFeedback(normalized);
}

export function writingFeedbackSectionLabel(
  title: string,
  locale: 'zh-TW' | 'en',
): string {
  const normalized = title.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized === 'organization') {
    return locale === 'en' ? 'Organization' : '組織與架構 Organization';
  }
  if (normalized === 'specific mistakes') {
    return locale === 'en' ? 'Specific mistakes' : '具體錯誤 Specific mistakes';
  }
  if (normalized.includes('task completion')) {
    return locale === 'en' ? 'Task Completion (TC)' : '任務完成 Task Completion (TC)';
  }
  if (normalized.includes('coherence') || normalized.includes('cohesion')) {
    return locale === 'en'
      ? 'Coherence and Cohesion (CC)'
      : '連貫與銜接 Coherence and Cohesion (CC)';
  }
  if (normalized.includes('lexical')) {
    return locale === 'en' ? 'Lexical Resource (LR)' : '字彙資源 Lexical Resource (LR)';
  }
  if (normalized.includes('grammatical')) {
    return locale === 'en'
      ? 'Grammatical Range and Accuracy (GRA)'
      : '文法範圍與正確性 Grammatical Range and Accuracy (GRA)';
  }
  return title;
}

export { DIMENSION_TITLES };
