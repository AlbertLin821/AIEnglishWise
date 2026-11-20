import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
export async function probeTaskMedia(bytes: Buffer, declaredMime: string, executable = 'ffprobe') {
  const magic = bytes.subarray(0, 12);
  const mime = magic.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
    : magic[0] === 255 && magic[1] === 216 && magic[2] === 255 ? 'image/jpeg'
    : magic.subarray(0, 4).toString() === 'RIFF' && magic.subarray(8, 12).toString() === 'WEBP' ? 'image/webp'
    : magic.subarray(0, 4).toString() === 'RIFF' && magic.subarray(8, 12).toString() === 'WAVE' ? 'audio/wav'
    : magic.subarray(0, 3).toString() === 'ID3' || magic[0] === 255 && (magic[1]! & 224) === 224 ? 'audio/mpeg'
    : magic.subarray(0, 4).toString() === 'OggS' ? 'audio/ogg'
    : magic.subarray(4, 8).toString() === 'ftyp' ? 'audio/mp4'
    : magic.subarray(0, 4).toString('hex') === '1a45dfa3' ? 'audio/webm' : null;
  if (!mime || !declaredMime.startsWith(mime.split('/')[0]! + '/')) throw new BadRequestException('Use PNG, JPG, WebP or MP3, WAV, M4A, Ogg, WebM audio');
  const kind = mime.startsWith('image/') ? 'image' : 'audio';
  if (!bytes.length || bytes.length > (kind === 'image' ? 12 : 20) * 1024 * 1024) throw new BadRequestException('Image limit is 12 MB; audio limit is 20 MB');
  const directory = await mkdtemp(join(tmpdir(), 'outwise-task-media-'));
  const file = join(directory, 'upload.bin');
  try {
    await writeFile(file, bytes);
    const { stdout } = await execute(executable, ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_entries', 'stream=codec_type,codec_name,width,height,duration:format=duration', '-of', 'json', file], { timeout: 15000, maxBuffer: 256 * 1024, windowsHide: true });
    const metadata = JSON.parse(stdout) as { streams?: Array<{ codec_type: string; codec_name: string; width?: number; height?: number; duration?: string }>; format?: { duration?: string } };
    const streams = metadata.streams ?? [];
    if (kind === 'image') {
      const image = streams.find(stream => ['png', 'mjpeg', 'webp'].includes(stream.codec_name));
      if (!image?.width || !image.height || image.width > 12000 || image.height > 12000 || image.width * image.height > 40000000 || streams.some(stream => stream.codec_type === 'audio')) throw new BadRequestException('Invalid image or image dimensions exceed 40 megapixels');
      return { kind, mimeType: mime, width: image.width, height: image.height, durationSeconds: null };
    }
    if (!streams.some(stream => stream.codec_type === 'audio') || streams.some(stream => stream.codec_type === 'video' && !['png', 'mjpeg'].includes(stream.codec_name))) throw new BadRequestException('A valid audio track without video is required');
    let duration = Number(metadata.format?.duration ?? streams.find(stream => stream.codec_type === 'audio')?.duration);
    if (!Number.isFinite(duration)) {
      const { stdout: packets } = await execute(executable, ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-select_streams', 'a:0', '-show_entries', 'packet=pts_time,duration_time', '-of', 'csv=p=0', file], { timeout: 15000, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
      duration = packets.split('\n').reduce((end, line) => { const [start, length] = line.split(',').map(Number); return Number.isFinite(start) ? Math.max(end, start! + (Number.isFinite(length) ? length! : 0)) : end; }, 0);
    }
    if (!Number.isFinite(duration) || duration <= 0 || duration > 600) throw new BadRequestException('Audio must have a readable duration of at most 10 minutes');
    return { kind, mimeType: mime, width: null, height: null, durationSeconds: duration };
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ServiceUnavailableException('Media verifier is unavailable; configure FFPROBE_PATH');
    throw new BadRequestException('The media file could not be verified');
  } finally { await unlink(file).catch(() => undefined); await rmdir(directory).catch(() => undefined); }
}
