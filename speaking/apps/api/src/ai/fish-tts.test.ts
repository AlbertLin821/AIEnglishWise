import { describe, expect, it, vi } from 'vitest';
import { FISH_VOICE_PRESETS, fishConfigured, fishSynthesize, fishVoices } from './fish-tts.js';
import { ttsInput } from '../exams/task-assets.module.js';

const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(64)]);
const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(64)]);
const reply = (bytes: Buffer, status = 200) => vi.fn(async () => new Response(new Uint8Array(bytes), { status }));

describe('Fish Audio TTS', () => {
  it('is only enabled when an API key is set', () => {
    expect(fishConfigured({})).toBe(false);
    expect(fishConfigured({ apiKey: '  ' })).toBe(false);
    expect(fishConfigured({ apiKey: 'key' })).toBe(true);
  });

  it('sends the documented request and returns mp3 audio', async () => {
    const fetcher = reply(mp3);
    const result = await fishSynthesize({ apiKey: 'secret', voiceId: 'default-voice' }, { text: 'Hello there.', format: 'mp3', speed: 0.9 }, fetcher as unknown as typeof fetch);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.fish.audio/v1/tts');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer secret', model: 's3-pro' });
    expect(JSON.parse(init.body as string)).toMatchObject({ text: 'Hello there.', format: 'mp3', reference_id: 'default-voice', language: 'en', prosody: { speed: 0.9 } });
    expect(result).toMatchObject({ mime: 'audio/mpeg', model: 'fish-audio/s3-pro' });
  });

  it('lets a request override the configured voice and model', async () => {
    const fetcher = reply(wav);
    await fishSynthesize({ apiKey: 'k', model: 's2.1-pro', voiceId: 'a' }, { text: 'Hi.', format: 'wav', voiceId: 'b' }, fetcher as unknown as typeof fetch);
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toMatchObject({ model: 's2.1-pro' });
    expect(JSON.parse(init.body as string)).toMatchObject({ reference_id: 'b', format: 'wav' });
  });

  it('maps provider failures to clear error codes', async () => {
    await expect(fishSynthesize({ apiKey: 'k' }, { text: 'Hi.', format: 'mp3' }, reply(mp3, 401) as unknown as typeof fetch)).rejects.toMatchObject({ response: { code: 'TTS_AUTH_FAILED' } });
    await expect(fishSynthesize({ apiKey: 'k' }, { text: 'Hi.', format: 'mp3' }, reply(mp3, 402) as unknown as typeof fetch)).rejects.toMatchObject({ response: { code: 'TTS_NO_CREDIT' } });
    await expect(fishSynthesize({ apiKey: 'k' }, { text: 'Hi.', format: 'mp3' }, reply(mp3, 429) as unknown as typeof fetch)).rejects.toMatchObject({ response: { code: 'TTS_BUSY' } });
  });

  it('rejects audio that does not match the requested format', async () => {
    await expect(fishSynthesize({ apiKey: 'k' }, { text: 'Hi.', format: 'wav' }, reply(mp3) as unknown as typeof fetch)).rejects.toMatchObject({ response: { code: 'TTS_INVALID_AUDIO' } });
  });

  it('accepts English text only, up to 5000 characters', () => {
    expect(ttsInput.safeParse({ text: 'Welcome to the museum.' }).success).toBe(true);
    expect(ttsInput.safeParse({ text: '歡迎光臨' }).success).toBe(false);
    expect(ttsInput.safeParse({ text: 'a'.repeat(5001) }).success).toBe(false);
    expect(ttsInput.safeParse({ text: 'Hi.', voice: 'uk-male' }).success).toBe(true);
    expect(ttsInput.safeParse({ text: 'Hi.', voice: 'au-female' }).success).toBe(false);
  });

  it('offers four preset voices that a valid override can replace', () => {
    expect(Object.keys(FISH_VOICE_PRESETS)).toEqual(['us-female', 'us-male', 'uk-female', 'uk-male']);
    const id = 'a'.repeat(32);
    expect(fishVoices('uk-male=' + id + ',us-male=bad,xx=' + id)).toEqual({ ...FISH_VOICE_PRESETS, 'uk-male': id });
  });
});
