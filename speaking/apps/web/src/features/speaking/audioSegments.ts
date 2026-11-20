export async function decodeAudio(blob: Blob) {
  const decoder = new AudioContext();
  try { return await decoder.decodeAudioData(await blob.arrayBuffer()); }
  finally { await decoder.close(); }
}
export function wav(buffers: AudioBuffer[], fromMs = 0): Blob {
  const rate = 16000;
  const total = buffers.reduce((sum, buffer) => sum + Math.round(buffer.duration*rate), 0);
  const start = Math.min(total, Math.max(0, Math.round(fromMs*rate/1000)));
  const bytes = new ArrayBuffer(44+(total-start)*2), view = new DataView(bytes);
  const text = (offset: number, value: string) => [...value].forEach((letter, i) => view.setUint8(offset+i, letter.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, bytes.byteLength-8, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate*2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, bytes.byteLength-44, true);
  let index = 0;
  for (const buffer of buffers) {
    const length = Math.round(buffer.duration*rate), channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    for (let i = 0; i < length; i++, index++) {
      if (index < start) continue;
      const position = Math.min(buffer.length-1, Math.floor(i*buffer.sampleRate/rate));
      const value = Math.max(-1, Math.min(1, channels.reduce((sum, channel) => sum+channel[position]!, 0)/channels.length));
      view.setInt16(44+(index-start)*2, Math.round(value*(value < 0 ? 32768 : 32767)), true);
    }
  }
  return new Blob([bytes], { type: 'audio/wav' });
}
