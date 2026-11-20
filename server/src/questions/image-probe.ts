import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';

export async function validateQuestionImage(bytes: Buffer, mimeType: string) {
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(process.env.FFPROBE_PATH || 'ffprobe', ['-v','error','-protocol_whitelist','file,pipe','-show_streams','-of','json','-i','pipe:0'], { timeout: 5000, maxBuffer: 256000, windowsHide: true }, (error, stdout) => {
      if (error) return reject((error as NodeJS.ErrnoException).code === 'ENOENT' ? new ServiceUnavailableException('圖片驗證工具尚未設定，請聯絡管理員') : new BadRequestException('圖片內容損壞或無法辨識'));
      resolve(stdout);
    });
    child.stdin?.on('error', () => undefined); child.stdin?.end(bytes);
  });
  let streams: Array<{ codec_name?: string; codec_type?: string; width?: number; height?: number }>;
  try { streams = JSON.parse(output).streams; } catch { throw new BadRequestException('圖片內容無法辨識'); }
  const video = streams?.filter(stream => stream.codec_type === 'video');
  const expected = ({ 'image/png': 'png', 'image/jpeg': 'mjpeg', 'image/webp': 'webp', 'image/gif': 'gif' } as Record<string,string>)[mimeType];
  if (video?.length !== 1 || streams.some(stream => stream.codec_type !== 'video') || video[0].codec_name !== expected || !video[0].width || !video[0].height || video[0].width > 4096 || video[0].height > 4096) throw new BadRequestException('請使用正確格式且尺寸不超過 4096 × 4096 的圖片');
}
