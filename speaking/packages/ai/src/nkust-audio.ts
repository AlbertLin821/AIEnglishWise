import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import type { TranscribeInput } from './types.js';

const run = promisify(execFile);
const browserFormats = new Map([
  ['audio/webm', 'matroska'],
  ['audio/ogg', 'ogg'],
  ['audio/mp4', 'mov'],
  ['audio/x-m4a', 'mov'],
]);
const maxInputBytes = 25 * 1024 * 1024;
// Ten minutes of mono, 16 kHz, 16-bit PCM plus the WAV header.
const maxWavBytes = 600 * 16000 * 2 + 1024;

export async function prepareNkustAudio(input: TranscribeInput): Promise<TranscribeInput> {
  const mime = input.mimeType.split(';', 1)[0]!.trim().toLowerCase();
  const demuxer = browserFormats.get(mime);
  if (!demuxer) return input;
  if (!input.audio.length || input.audio.length > maxInputBytes) {
    throw new Error('Recording size is outside the campus transcription limits.');
  }

  const dir = await mkdtemp(join(tmpdir(), 'speakingwise-asr-'));
  try {
    const source = join(dir, 'recording');
    const target = join(dir, 'answer.wav');
    await writeFile(source, input.audio);
    await run('ffmpeg', [
      '-nostdin', '-loglevel', 'error', '-xerror', '-max_alloc', '67108864',
      '-protocol_whitelist', 'file', '-threads', '1', '-f', demuxer, '-i', source,
      '-map', '0:a:0', '-map_metadata', '-1', '-vn', '-sn', '-dn',
      '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-threads', '1',
      // Bound disk use, leaving a margin so an overlong recording is rejected, never sent truncated.
      '-t', '601', '-f', 'wav', target,
    ], { timeout: 20_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024, windowsHide: true })
      .catch(() => { throw new Error('Could not convert the recording for campus transcription.'); });
    if ((await stat(target)).size > maxWavBytes) {
      throw new Error('Recording exceeds the campus transcription duration limit.');
    }
    return { ...input, audio: await readFile(target), mimeType: 'audio/wav' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
