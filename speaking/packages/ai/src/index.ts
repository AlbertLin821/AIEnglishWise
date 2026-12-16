export { prepareNkustAudio } from './nkust-audio.js';
import { createGeminiGateway } from './gemini.js';
import { createOpenAiGateway } from './openai.js';
import { createSyntheticGateway } from './synthetic.js';
import type { AiGateway } from './types.js';

export type AiProvider = 'gemini' | 'openai' | 'synthetic' | 'auto';

export interface CreateGatewayOptions {
  /** auto 會優先選有金鑰的供應器。 */
  provider: AiProvider;
  geminiApiKey?: string;
  geminiModel?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  openaiTranscriptionModel?: string;
  openaiBaseUrl?: string;
  nkustApiKey?: string;
  nkustModel?: string;
  nkustBaseUrl?: string;
  nkustTranscriptionModel?: string;
}

/**
 * 依設定建立 AI gateway。
 *
 * - `auto`（預設）：有 Gemini 金鑰就用 Gemini，有 OpenAI 金鑰就用 OpenAI，兩個都有則依序嘗試。
 * - 指定 `gemini` 或 `openai`：只走該供應者，沒有金鑰就退回合成供應器。
 * - 沒有任何金鑰：退回合成供應者，產出會標示 provider=synthetic，
 *   前端據此顯示「示範結果」，不會冒充真的 AI 評分。
 */
export function createAiGateway(options: CreateGatewayOptions): AiGateway {
  if (options.nkustApiKey?.trim()) {
    const primary = createOpenAiGateway({
      provider: 'nkust',
      apiKey: options.nkustApiKey.trim(),
      model: options.nkustModel || options.openaiModel,
      baseUrl: (options.nkustBaseUrl || 'https://www.iai.nkust.edu.tw/aihub/v1').replace(/\/+$/, ''),
      transcriptionModel: options.nkustTranscriptionModel || options.openaiTranscriptionModel,
    });
    if (options.openaiApiKey) {
      return withFallback(primary, createOpenAiGateway({
        apiKey: options.openaiApiKey,
        model: options.openaiModel,
        transcriptionModel: options.openaiTranscriptionModel,
        baseUrl: options.openaiBaseUrl,
      }));
    }
    return primary;
  }
  const { provider } = options;
  if (provider === 'auto' && options.geminiApiKey && options.openaiApiKey) {
    return withFallback(
      createGeminiGateway({ apiKey: options.geminiApiKey, model: options.geminiModel ?? 'gemini-2.5-flash' }),
      createOpenAiGateway({ apiKey: options.openaiApiKey, model: options.openaiModel, transcriptionModel: options.openaiTranscriptionModel, baseUrl: options.openaiBaseUrl }),
    );
  }

  if (provider === 'gemini' || (provider === 'auto' && options.geminiApiKey)) {
    if (options.geminiApiKey) {
      return createGeminiGateway({
        apiKey: options.geminiApiKey,
        model: options.geminiModel ?? 'gemini-2.5-flash',
      });
    }
  }

  if (provider === 'openai' || (provider === 'auto' && options.openaiApiKey)) {
    if (options.openaiApiKey) {
      return createOpenAiGateway({
        apiKey: options.openaiApiKey,
        model: options.openaiModel,
        transcriptionModel: options.openaiTranscriptionModel,
        baseUrl: options.openaiBaseUrl,
      });
    }
  }

  return createSyntheticGateway();
}

export function withFallback(primary: AiGateway, fallback: AiGateway): AiGateway {
  return {
    name: primary.name,
    async generateJson(system, payload) {
      try {
        if (!primary.generateJson) throw new Error('Provider does not support JSON generation');
        return await primary.generateJson(system, payload);
      } catch (error) {
        if (!fallback.generateJson) throw error;
        return fallback.generateJson(system, payload);
      }
    },
    async transcribe(input) { try { return await primary.transcribe(input); } catch { return fallback.transcribe(input); } },
    async score(input) { try { return await primary.score(input); } catch { return fallback.score(input); } },
  };
}

export { createGeminiGateway } from './gemini.js';
export { createOpenAiGateway } from './openai.js';
export { createSyntheticGateway } from './synthetic.js';
export * from './types.js';
export * from './cafp.js';
