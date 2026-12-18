import { ServiceUnavailableException } from '@nestjs/common';

export interface FishTtsConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  voiceId?: string;
}

export interface FishTtsRequest {
  text: string;
  format: 'mp3' | 'wav';
  voiceId?: string;
  /** 0.5 到 2.0，1 為正常語速。 */
  speed?: number;
}

export const FISH_DEFAULT_MODEL = 's3-pro';

/** 題目語音可選的四種聲音：美式／英式 × 女聲／男聲。ID 來自 Fish Audio 公開聲音庫。 */
export const FISH_VOICE_KEYS = ['us-female', 'us-male', 'uk-female', 'uk-male'] as const;
export type FishVoiceKey = (typeof FISH_VOICE_KEYS)[number];
export const FISH_VOICE_PRESETS: Record<FishVoiceKey, string> = {
  'us-female': '6af350b749ab4ebfa92df8cf370b2fe0',
  'us-male': '6d7b6ebb1e6242399e6d640a6694c580',
  'uk-female': '91f2fedea8bc4465a6c668b2776be809',
  'uk-male': '4ded85577e3243dcae310903d0ae75cc',
};

/** 讀取 FISH_AUDIO_VOICES（例如 us-female=<id>,uk-male=<id>）覆寫預設聲音。 */
export function fishVoices(override?: string): Record<FishVoiceKey, string> {
  const voices = { ...FISH_VOICE_PRESETS };
  for (const pair of (override ?? '').split(',')) {
    const [key, id] = pair.split('=').map(part => part.trim());
    if ((FISH_VOICE_KEYS as readonly string[]).includes(key ?? '') && /^[0-9a-f]{32}$/i.test(id ?? '')) voices[key as FishVoiceKey] = id!;
  }
  return voices;
}
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

export function fishConfigured(config: FishTtsConfig) {
  return Boolean(config.apiKey?.trim());
}

/** 呼叫 Fish Audio 的 POST /v1/tts，回傳音檔位元組與使用的模型。 */
export async function fishSynthesize(config: FishTtsConfig, request: FishTtsRequest, fetcher: typeof fetch = fetch) {
  const apiKey = config.apiKey?.trim();
  if (!apiKey) throw new ServiceUnavailableException({ code: 'TTS_UNAVAILABLE', message: 'Fish Audio is not configured' });
  const model = config.model?.trim() || FISH_DEFAULT_MODEL;
  const voiceId = request.voiceId?.trim() || config.voiceId?.trim();
  const base = (config.baseUrl?.trim() || 'https://api.fish.audio').replace(/\/+$/, '');
  const body: Record<string, unknown> = { text: request.text, format: request.format, language: 'en', normalize: true, latency: 'normal' };
  if (voiceId) body.reference_id = voiceId;
  if (request.format === 'mp3') body.mp3_bitrate = 128;
  if (request.speed !== undefined && request.speed !== 1) body.prosody = { speed: request.speed };
  const response = await fetcher(`${base}/v1/tts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', model },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const code = response.status === 401 || response.status === 403 ? 'TTS_AUTH_FAILED' : response.status === 402 ? 'TTS_NO_CREDIT' : response.status === 429 ? 'TTS_BUSY' : 'TTS_UNAVAILABLE';
    throw new ServiceUnavailableException({ code, message: `Fish Audio request failed (${response.status})` });
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const valid = request.format === 'wav'
    ? bytes.subarray(0, 4).toString() === 'RIFF'
    : bytes.subarray(0, 3).toString() === 'ID3' || (bytes[0] === 255 && (bytes[1]! & 224) === 224);
  if (!bytes.length || bytes.length > MAX_AUDIO_BYTES || !valid) throw new ServiceUnavailableException({ code: 'TTS_INVALID_AUDIO', message: 'Fish Audio returned invalid audio' });
  return { bytes, mime: request.format === 'wav' ? 'audio/wav' : 'audio/mpeg', model: `fish-audio/${model}` };
}
