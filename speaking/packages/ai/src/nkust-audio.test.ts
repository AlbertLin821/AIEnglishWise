import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAiGateway } from './index.js';
import { prepareNkustAudio } from './nkust-audio.js';

afterEach(() => vi.unstubAllGlobals());

function sample(format: string, encoder: string[]): Buffer {
  return execFileSync('ffmpeg', [
    '-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.12',
    ...encoder, '-f', format, 'pipe:1',
  ], { windowsHide: true });
}

describe('campus transcription audio', () => {
  it.each([
    ['audio/webm;codecs=opus', 'webm', ['-c:a', 'libopus']],
    ['audio/ogg;codecs=opus', 'ogg', ['-c:a', 'libopus']],
    ['audio/mp4', 'mp4', ['-c:a', 'aac', '-movflags', 'empty_moov+frag_keyframe']],
  ] as const)('sends %s as 16 kHz mono PCM WAV', async (mimeType, format, encoder) => {
    const audio = sample(format, [...encoder]);
    const original = Buffer.from(audio);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ text: 'Hello' }));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = createAiGateway({ provider: 'auto', nkustApiKey: 'campus', nkustTranscriptionModel: 'Asr' });
    const transcript = await gateway.transcribe({ audio, mimeType, locale: 'en' });
    const form = fetchMock.mock.calls[0]![1]!.body as FormData;
    const file = form.get('file') as File;
    const wav = Buffer.from(await file.arrayBuffer());
    expect(file.name).toBe('answer.wav');
    expect(file.type).toBe('audio/wav');
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    const fmt = wav.indexOf('fmt ') + 8;
    expect(wav.readUInt16LE(fmt)).toBe(1);
    expect(wav.readUInt16LE(fmt + 2)).toBe(1);
    expect(wav.readUInt32LE(fmt + 4)).toBe(16000);
    expect(wav.readUInt16LE(fmt + 14)).toBe(16);
    expect(audio).toEqual(original);
    expect(transcript.provider).toBe('nkust');
  });

  it('uses the original WebM when the campus service fails after conversion', async () => {
    const audio = sample('webm', ['-c:a', 'libopus']);
    const mimeType = 'audio/webm;codecs=opus';
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ text: 'Backup transcript' }));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = createAiGateway({ provider: 'auto', nkustApiKey: 'campus', openaiApiKey: 'backup' });
    const result = await gateway.transcribe({ audio, mimeType, locale: 'en' });
    const [url, request] = fetchMock.mock.calls[1]!;
    const file = (request!.body as FormData).get('file') as File;
    expect(String(url)).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(file.name).toBe('answer.webm');
    expect(file.type).toBe(mimeType);
    expect(Buffer.from(await file.arrayBuffer())).toEqual(audio);
    expect(result.provider).toBe('openai');
  });

  it('rejects unreadable or oversized input and passes an existing WAV through', async () => {
    const input = { audio: Buffer.from('unreadable'), mimeType: 'audio/webm', locale: 'en' };
    await expect(prepareNkustAudio(input)).rejects.toThrow('Could not convert');
    await expect(prepareNkustAudio({ ...input, audio: Buffer.alloc(25 * 1024 * 1024 + 1) }))
      .rejects.toThrow('size');
    const wav = { ...input, mimeType: 'audio/wav' };
    expect(await prepareNkustAudio(wav)).toBe(wav);
  });

  it('falls back with the unchanged file if the campus decoder cannot read it', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ text: 'Backup' }));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = createAiGateway({ provider: 'auto', nkustApiKey: 'campus', openaiApiKey: 'backup' });
    const input = { audio: Buffer.from('unreadable'), mimeType: 'audio/webm', locale: 'en' };
    const result = await gateway.transcribe(input);
    expect(result.provider).toBe('openai');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://api.openai.com/v1/audio/transcriptions');
    const file = (request!.body as FormData).get('file') as File;
    expect(Buffer.from(await file.arrayBuffer())).toEqual(input.audio);
  });
});
