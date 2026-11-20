import type {
  AiGateway,
  ScoreInput,
  ScoreResult,
  TranscribeInput,
  TranscriptResult,
} from './types.js';
import { PROMPT_VERSION } from './types.js';

/**
 * 沒有設定 AI 金鑰時使用的合成供應者。
 *
 * 這不是真的語音辨識或評分，只是讓整條流程（錄音 → 逐字稿 → 評分 → 推送）
 * 在本機可以跑完並驗證介面行為。產出的 provider 一律標為 'synthetic'，
 * 前端要據此顯示「示範結果」，不可當成真實評分。
 */
export function createSyntheticGateway(): AiGateway {
  return {
    name: 'synthetic',

    async transcribe(input: TranscribeInput): Promise<TranscriptResult> {
      const seconds = Math.max(1, Math.round(input.audio.length / 16000));

      return {
        text: '（示範逐字稿：目前使用合成供應者，未接上真正的語音辨識。）',
        language: 'en',
        segments: [
          {
            start: 0,
            end: seconds,
            text: '（示範逐字稿）',
            confidence: 0,
          },
        ],
        words: [],
        provider: 'synthetic',
      };
    },

    async score(input: ScoreInput): Promise<ScoreResult> {
      const words = input.transcript.trim().split(/\s+/).filter(Boolean).length;

      return {
        overall: 0,
        dimensions: {
          pronunciation: 0,
          fluency: 0,
          grammar: 0,
          vocabulary: 0,
          taskResponse: 0,
        },
        strengths: [],
        improvements: [
          '目前使用合成供應者，尚未接上真正的 AI 評分。設定 AI 金鑰後才會有實際建議。',
        ],
        provider: 'synthetic',
        promptVersion: PROMPT_VERSION,
        model: 'synthetic',
      };
    },
  };
}
