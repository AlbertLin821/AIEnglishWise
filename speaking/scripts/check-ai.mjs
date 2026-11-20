/**
 * 檢查 AI 供應者是否真的能用。
 *
 * 用法： node scripts/check-ai.mjs [音檔路徑]
 * 預設音檔是 OpenAI whisper 測試素材（tests/jfk.flac）。
 *
 * 會讀根目錄的 .env 取得金鑰，輸出逐字稿與評分結果。
 * 金鑰不會被印出。
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createAiGateway } from '@speakingwise/ai';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = resolve(root, '.env');

if (!existsSync(envPath)) {
  console.error('找不到 .env，請先複製 .env.example 並填入金鑰。');
  process.exit(1);
}

const envText = readFileSync(envPath, 'utf8');
const read = (key) => {
  const match = envText.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim().replace(/^["']|["']$/g, '') : undefined;
};

const audioPath =
  process.argv[2] ?? resolve(root, 'node_modules/.cache/jfk.flac');

if (!existsSync(audioPath)) {
  console.error(`找不到音檔：${audioPath}`);
  console.error('可從 https://github.com/openai/whisper/raw/main/tests/jfk.flac 下載後再試。');
  process.exit(1);
}

const gateway = createAiGateway({
  provider: (read('AI_PROVIDER') ?? 'auto').toLowerCase(),
  geminiApiKey: read('GEMINI_API_KEY') || undefined,
  geminiModel: read('GEMINI_MODEL') || undefined,
  openaiApiKey: read('OPENAI_API_KEY') || undefined,
  openaiModel: read('OPENAI_MODEL') || undefined,
  openaiTranscriptionModel: read('OPENAI_TRANSCRIPTION_MODEL') || undefined,
  openaiBaseUrl: read('OPENAI_BASE_URL') || undefined,
});

console.log('provider:', gateway.name);

if (gateway.name === 'synthetic') {
  console.log('沒有可用的金鑰，目前是合成供應器。');
  process.exit(0);
}

const audio = readFileSync(audioPath);

console.log('\n--- transcribe ---');
const transcribeStart = Date.now();
const transcript = await gateway.transcribe({
  audio,
  mimeType: audioPath.endsWith('.flac') ? 'audio/flac' : 'audio/wav',
  locale: 'zh-TW',
});
console.log(`(${Date.now() - transcribeStart}ms)`);
console.log(transcript.text);
console.log('segments:', transcript.segments.length);

console.log('\n--- score ---');
const scoreStart = Date.now();
const score = await gateway.score({
  transcript: transcript.text,
  taskType: 'EXPRESS_OPINION',
  prompt: 'Do you prefer working alone or in a team? Explain why.',
  locale: 'zh-TW',
});
console.log(`(${Date.now() - scoreStart}ms)`);
console.log(JSON.stringify(score, null, 2));
