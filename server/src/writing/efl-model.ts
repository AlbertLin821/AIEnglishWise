import { ServiceUnavailableException } from '@nestjs/common';
import { NKUST_BASE_URL, writingAiFetch } from '../nkust-fetch';
import { parseQuestionContentMeta, richQuestionHtmlToPlainText } from '../questions/question-content.util';
import type { Generate } from './toolkit';

export const ENGLISH = new Set([
  'essay',
  'general_paragraph_writing',
  'essay_writing',
  'paragraph_writing',
  'email_writing',
  'academic_discussion',
]);
export const isEfl = (snapshot: unknown) => (snapshot as { policy?: unknown } | null)?.policy === 'efl-v2';

export type EflQuestion = {
  id: number;
  type: string;
  content: string | null;
  contentHtml: string | null;
  contentJson: unknown;
  word1?: string | null;
  word2?: string | null;
  imageAlt?: string | null;
};

export function eflTask(q: EflQuestion) {
  const m = parseQuestionContentMeta(q.contentJson);
  const plain = richQuestionHtmlToPlainText;
  return [
    q.content?.trim() || plain(q.contentHtml),
    plain(m.directionsHtml),
    plain(m.writingPointsHtml),
    m.emailTo && 'To: ' + m.emailTo,
    m.emailSubject && 'Subject: ' + m.emailSubject,
    plain(m.student1ResponseHtml),
    plain(m.student2ResponseHtml),
    q.imageAlt && 'Picture: ' + q.imageAlt,
    q.word1 && 'Required words: ' + [q.word1, q.word2].filter(Boolean).join(', '),
    m.suggestedWordCount && 'Suggested length: ' + m.suggestedWordCount,
  ]
    .filter(Boolean)
    .join('\n');
}

// The returned client tracks the actual model used for each request in this turn.
export function eflModel(temperature?: number, deadline?: AbortSignal) {
  const models: string[] = [];
  const env = process.env;
  const providers = [
    {
      key: env.NKUST_AI_API_KEY,
      model: env.NKUST_AI_MODEL || 'Furen-std',
      base: env.NKUST_AI_BASE_URL || NKUST_BASE_URL,
      campus: true,
    },
    {
      key: env.OPENAI_API_KEY,
      model: env.AI_MODEL && /^(gpt-|o\d)/i.test(env.AI_MODEL) ? env.AI_MODEL : 'gpt-4o',
      base: env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
      campus: false,
    },
  ].filter((p) => p.key);
  const generate: Generate = async (system, payload) => {
    for (const p of providers) {
      if (deadline?.aborted) break;
      try {
        const timeout = AbortSignal.timeout(providers.length > 1 ? 25000 : 48000);
        const res = await writingAiFetch(p.base.replace(/\/$/, '') + '/chat/completions', {
          method: 'POST',
          signal: deadline ? AbortSignal.any([deadline, timeout]) : timeout,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + p.key },
          body: JSON.stringify({
            model: p.model,
            ...(p.campus ? { temperature: temperature ?? 0 } : {
              response_format: { type: 'json_object' }, store: false,
              ...(!/^(gpt-5|o\d)/i.test(p.model) ? { temperature } : {}),
            }),
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: JSON.stringify(payload) },
            ],
          }),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          model?: string;
          choices?: Array<{ finish_reason: string; message: { content: string; refusal?: unknown } }>;
        };
        const item = data.choices?.[0];
        if (!item || item.finish_reason !== 'stop' || item.message.refusal) continue;
        const parsed: unknown = JSON.parse(
          item.message.content.trim().replace(/^\x60{3}(?:json)?\s*|\x60{3}$/gi, ''),
        );
        models.push(data.model || p.model);
        return parsed;
      } catch {
        /* Try the next configured provider without logging the student's work. */
      }
    }
    throw new ServiceUnavailableException('目前無法連線評分服務，請稍後重試。本次不計分。');
  };
  return { models, generate };
}
