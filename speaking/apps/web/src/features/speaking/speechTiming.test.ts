import { describe, expect, it } from 'vitest';
import { speechTiming } from './speechTiming';

describe('SpeakWise 3.0, 20 ms energy windows', () => {
  it('excludes leading and trailing silence, includes internal pauses in WPM', () => {
    const samples = new Float32Array(46400);
    for (let i = 0; i < samples.length; i++) {
      if ((i >= 3200 && i < 19200) || (i >= 27200 && i < 43200)) {
        samples[i] = 6000 * Math.sin(2 * Math.PI * 400 * i / 16000) / 32768;
      }
    }
    const result = speechTiming(samples, 16000, 'I’m okay, I have 2.');
    expect(result).toMatchObject({ duration: 2.5, pauseTime: 0.5, ratio: 0.2, wpm: 120, words: 5, continuous: false,
      pauses: [{ start: 1.2, end: 1.7, duration: 0.5 }] });
    expect(speechTiming(samples, 16000, '')?.wpm).toBeNull();
  });
  it('does not report metrics for very short, quiet or silent audio', () => {
    expect(speechTiming(new Float32Array(16000), 16000, 'Hi')).toBeNull();
    expect(speechTiming(new Float32Array(16000).fill(0.003), 16000, 'Hi')).toBeNull();
    expect(speechTiming(new Float32Array(7900).fill(1), 16000, 'Hi')).toBeNull();
  });
  it('detects gaps starting at 300 ms and warns about a continuous signal', () => {
    const data = new Float32Array(48000).fill(0.2);
    expect(speechTiming(data, 48000, 'Hi')?.continuous).toBe(true);
    data.fill(0, 9600, 9600 + 14 * 960);
    expect(speechTiming(data, 48000, 'Hi')?.pauses).toEqual([]);
    data.fill(0, 9600, 9600 + 15 * 960);
    expect(speechTiming(data, 48000, 'Hi')?.longest?.duration).toBe(0.3);
  });
});
