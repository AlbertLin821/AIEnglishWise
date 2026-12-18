import type {
  AiGateway,
  ScoreInput,
  ScoreResult,
  TranscribeInput,
  TranscriptResult,
} from './types.js';
import { PROMPT_VERSION } from './types.js';
import { SCORE_SCHEMA, TRANSCRIPT_SCHEMA, buildScorePrompt } from './schema.js';
import { parseCafp } from './cafp.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GeminiOptions {
  apiKey: string;
  model: string;
}

/**
 * Gemini 供應者。
 * 用 REST 直接呼叫，避免額外的 SDK 依賴；音訊以 inline_data 帶入。
 */
export function createGeminiGateway({ apiKey, model }: GeminiOptions): AiGateway {
  async function generate(parts: unknown[], responseSchema: unknown, system?: string) {
    const response = await fetch(`${API_BASE}/${model}:generateContent`, {
      method: 'POST',
      signal: AbortSignal.timeout(55000),
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts }],
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Gemini API ${response.status}: ${await response.text()}`);
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    return payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  return {
    name: 'gemini',
    async generateJson(system, payload) {
      const raw = await generate([{ text: JSON.stringify(payload) }], undefined, system);
      return { result: JSON.parse(raw) as unknown, model, provider: 'gemini' };
    },

    async transcribe(input: TranscribeInput): Promise<TranscriptResult> {
      const raw = await generate(
        [
          {
            text: 'You transcribe English speech exam recordings. Return the exact spoken text with timestamps in seconds. Do not translate.',
          },
          {
            inline_data: {
              mime_type: input.mimeType,
              data: input.audio.toString('base64'),
            },
          },
        ],
        TRANSCRIPT_SCHEMA,
      );

      const parsed = JSON.parse(raw) as {
        text: string;
        segments: Array<{ start: number; end: number; text: string }>;
      };

      return {
        text: parsed.text ?? '',
        language: 'en',
        segments: (parsed.segments ?? []).map((segment) => ({
          start: segment.start,
          end: segment.end,
          text: segment.text,
          confidence: null,
        })),
        words: [],
        provider: 'gemini',
      };
    },

    async score(input: ScoreInput): Promise<ScoreResult> {
      const raw = await generate([{ text: buildScorePrompt(input) }], SCORE_SCHEMA);

      const parsed = JSON.parse(raw) as Record<string, unknown>;

      return parseCafp(parsed, input, 'gemini', model, PROMPT_VERSION);
    },
  };
}
