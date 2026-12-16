export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  confidence: number | null;
}

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
  confidence: number | null;
}

export interface TranscriptResult {
  text: string;
  language: string;
  segments: TranscriptSegment[];
  words: TranscriptWord[];
  /** 產生這份逐字稿的供應者，合成結果會是 'synthetic'。 */
  provider: string;
}

export type ScoreDimensions = Record<string, number>;

export interface ScoreResult {
  overall: number;
  dimensions: ScoreDimensions;
  strengths: string[];
  improvements: string[];
  sampleAnswer?: string;
  provider: string;
  promptVersion: string;
  /** 評分使用的模型名稱。 */
  model: string;
  cafp?: import('./cafp.js').CafpAssessment;
}

export interface TranscribeInput {
  audio: Buffer;
  mimeType: string;
  /** 回饋要用的語言。 */
  locale: string;
}

export interface ScoreInput {
  batchKey?: string;
  transcript: string;
  taskType: string;
  /** 題目的英文內容與作答要求。 */
  prompt: string;
  /** 回饋要用的語言。 */
  locale: string;
}

export interface AiGateway {
  /** 供應者名稱，合成結果為 'synthetic'。 */
  name: string;
  generateJson?: (system: string, payload: Record<string, unknown>) => Promise<{ result: unknown; provider: string; model: string }>;
  transcribe: (input: TranscribeInput) => Promise<TranscriptResult>;
  score: (input: ScoreInput) => Promise<ScoreResult>;
}

export const PROMPT_VERSION = 'speaking-cafp-v3';
