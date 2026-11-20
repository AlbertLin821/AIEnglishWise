export function getLocalizedAiFeedback(
  feedback: string | null | undefined,
  locale: 'zh-TW' | 'en',
): string {
  const original = String(feedback ?? '').trim();
  if (/(?:^|\s)(?:EN|ZH|VI):\s*\S/i.test(original)) return sanitizeTechnicalAiFailureFeedback(original);
  const raw = stripEmbeddedOverallFeedback(original);
  if (!raw) return '';
  if (/VI:\s*\S/i.test(raw)) return raw;

  const sanitized = sanitizeTechnicalAiFailureFeedback(raw);
  if (sanitized !== raw) return sanitized;

  const normalized = raw.replace(/\r\n/g, '\n');
  const enMatch = normalized.match(/EN:\s*([\s\S]*?)(?:\s+ZH:\s*|$)/i);
  const zhMatch = normalized.match(/ZH:\s*([\s\S]*?)$/i);

  if (locale === 'en' && enMatch?.[1]?.trim()) {
    return enMatch[1].trim();
  }
  if (locale !== 'en' && zhMatch?.[1]?.trim()) {
    return zhMatch[1].trim();
  }

  if (locale === 'en' && zhMatch?.[1]?.trim() && !enMatch?.[1]?.trim()) {
    return zhMatch[1].trim();
  }
  if (locale !== 'en' && enMatch?.[1]?.trim() && !zhMatch?.[1]?.trim()) {
    return enMatch[1].trim();
  }

  return raw;
}

/** Hide OpenAI / provider technical errors that were mistakenly stored in aiFeedback. */
export function sanitizeTechnicalAiFailureFeedback(feedback: string): string {
  const text = String(feedback ?? '');
  if (
    /Invalid schema for response_format|writing_batch_grading|response_format '|openai|json_schema|BadRequestError|status code 4\d\d/i.test(
      text,
    )
  ) {
    return 'AI 評分暫時無法完成，已標記為待人工複閱。請稍後由教師重新批改。';
  }
  return text;
}

export function stripEmbeddedOverallFeedback(feedback: string | null | undefined): string {
  const raw = String(feedback ?? '').trim();
  if (!raw) return '';

  const normalized = raw.replace(/\r\n/g, '\n');
  const cutPatterns = [
    /^\s*Summary\s*$/im,
    /^\s*Total Score\s*:/im,
    /^\s*Overall Feedback\s*:/im,
  ];
  const cutAt = cutPatterns
    .map((pattern) => normalized.search(pattern))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0];

  return (cutAt === undefined ? normalized : normalized.slice(0, cutAt)).trim();
}

export function stripPromptPlaceholders(feedback: string | null | undefined): string {
  const raw = String(feedback ?? '').trim();
  if (!raw) return '';

  return raw
    .replace(/\[?用繁體中文說明具體問題，並直接告訴學生應如何修改。]?\s*/g, '')
    .replace(/\[?接著用繁體中文提供一個簡潔的整體評語。內容需說明學生主要問題，以及最需要改進的方向。]?\s*/g, '')
    .replace(/\[?State the exact problem and directly explain how the student should revise it in English\.]?\s*/g, '')
    .replace(/\[?Provide one concise overall comment in English\. The comment should mention the main writing problem and one clear direction for improvement\.]?\s*/g, '')
    .replace(/\[?Repeat the student's sentence and underline only the incorrect parts using <u>\.\.\.<\/u>\.]?\s*/g, '')
    .replace(/\[?incorrect part]?\s*/g, '')
    .replace(/\[?revision suggestion]?\s*/g, '')
    .trim();
}

export function formatBilingualAiFeedback(feedback: string | null | undefined): string {
  const raw = stripPromptPlaceholders(stripEmbeddedOverallFeedback(feedback));
  if (!raw) return '';

  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+(VI:)/gi, '\n$1')
    .replace(/[ \t]+(ZH:)/gi, '\n$1')
    .replace(/[ \t]+(EN:)/gi, '\n$1')
    .replace(/^(EN:)\s*/i, '$1 ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
