import type {
  AiGateway,
  ScoreInput,
  ScoreResult,
  TranscribeInput,
  TranscriptResult,
} from './types.js';
import { PROMPT_VERSION } from './types.js';
import { SCORE_SCHEMA, buildScorePrompt } from './schema.js';
import { parseCafp } from './cafp.js';
import { prepareNkustAudio } from './nkust-audio.js';

const API_BASE = 'https://api.openai.com/v1';

/** 從 mime type 推副檔名，OpenAI 會依副檔名判斷音訊格式。 */
function extensionFor(mimeType: string): string {
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('flac')) return 'flac';
  if (mimeType.includes('mp3') || mimeType.includes('mpeg')) return 'mp3';
  if (mimeType.includes('wav')) return 'wav';
  return 'webm';
}

export interface OpenAiOptions {
  apiKey: string;
  provider?: 'openai' | 'nkust';
  /** 評分用的模型，預設跟 WriteWise AI 一致。 */
  model?: string;
  /** 語音辨識用的模型。whisper-1 支援 verbose_json 會附 segments 與 words。 */
  transcriptionModel?: string;
  /** 需要時可改寫 base URL（例如走 proxy）。 */
  baseUrl?: string;
}

/**
 * OpenAI 供應者。
 * 語音辨識走 /audio/transcriptions（verbose_json 會給 segments），
 * 評分走 /chat/completions 並要求 json_schema 結構化輸出。
 */
export function createOpenAiGateway({
  apiKey,
  provider = 'openai',
  model = 'gpt-5-mini',
  transcriptionModel = 'whisper-1',
  baseUrl = API_BASE,
}: OpenAiOptions): AiGateway {
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };

  return {
    name: provider,

    async transcribe(input: TranscribeInput): Promise<TranscriptResult> {
      const recording = provider === 'nkust' ? await prepareNkustAudio(input) : input;
      const extension = extensionFor(recording.mimeType.toLowerCase());

      const buildForm = (responseFormat: string) => {
        const form = new FormData();
        form.append(
          'file',
          new Blob([new Uint8Array(recording.audio)], { type: recording.mimeType }),
          `answer.${extension}`,
        );
        form.append('model', transcriptionModel);
        form.append('response_format', responseFormat);
        form.append('language', 'en');
        return form;
      };

      // 多數轉錄模型支援 verbose_json（會附 segments），少數新模型只收 json。
      // 先用 verbose_json，被拒絕就退回 json 並把整段當成一個 segment。
      let response = await fetch(`${baseUrl}/audio/transcriptions`, {
        signal: AbortSignal.timeout(60000),
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: buildForm('verbose_json'),
      });

      let segmentsSupported = true;

      if (!response.ok && response.status === 400) {
        const message = await response.text();
        if (!message.includes('verbose_json')) {
          throw new Error(`OpenAI transcription ${response.status}: ${message}`);
        }
        segmentsSupported = false;
        response = await fetch(`${baseUrl}/audio/transcriptions`, {
          signal: AbortSignal.timeout(60000),
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}` },
          body: buildForm('json'),
        });
      }

      if (!response.ok) {
        throw new Error(`OpenAI transcription ${response.status}: ${await response.text()}`);
      }

      const payload = (await response.json()) as {
        text?: string;
        duration?: number;
        segments?: Array<{ start?: number; end?: number; text?: string }>;
      };

      const text = payload.text ?? '';
      const segments = segmentsSupported
        ? (payload.segments ?? []).map((segment) => ({
            start: segment.start ?? 0,
            end: segment.end ?? 0,
            text: segment.text ?? '',
            confidence: null,
          }))
        : [
            {
              start: 0,
              end: payload.duration ?? 0,
              text,
              confidence: null,
            },
          ];

      return {
        text,
        language: 'en',
        segments,
        words: [],
        provider,
      };
    },

    async score(input: ScoreInput): Promise<ScoreResult> {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        signal: AbortSignal.timeout(60000),
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'You score English speaking exam answers.' },
            { role: 'user', content: buildScorePrompt(input) },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'speaking_score',
              strict: true,
              schema: SCORE_SCHEMA,
            },
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI scoring ${response.status}: ${await response.text()}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };

      const raw = payload.choices?.[0]?.message?.content ?? '{}';
      const parsed = JSON.parse(raw) as Record<string, unknown>;

      return parseCafp(parsed, input, provider, model, PROMPT_VERSION);
    },
  };
}
