export type Pause = { start: number; end: number; duration: number };

export function speechTiming(samples: Float32Array, rate: number, transcript: string) {
  const step = Math.round(rate * 0.02);
  if (step < 1 || samples.length < step * 25) return null;
  const rms: number[] = [];
  for (let i = 0; i + step <= samples.length; i += step) {
    let power = 0;
    for (let j = i; j < i + step; j++) power += samples[j]! ** 2;
    rms.push(Math.sqrt(power / step));
  }
  const p95 = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)]!;
  const threshold = Math.max(0.00316, 0.08 * p95);
  const active = rms.flatMap((value, i) => value >= threshold ? [i] : []);
  if (active.length < 10) return null;
  const duration = (active.at(-1)! - active[0]! + 1) / 50;
  const pauses: Pause[] = [];
  for (let i = 1; i < active.length; i++) {
    const start = active[i - 1]! + 1, end = active[i]!;
    if (end - start >= 15) pauses.push({ start: start / 50, end: end / 50, duration: (end - start) / 50 });
  }
  const pauseTime = pauses.reduce((sum, pause) => sum + pause.duration, 0);
  const words = transcript.toLowerCase().replaceAll('’', "'").match(/[a-z]+(?:'[a-z]+)*|[0-9]+/g)?.length;
  return {
    duration, pauses, pauseTime, ratio: pauseTime / duration, words,
    longest: pauses.sort((a, b) => b.duration - a.duration)[0],
    wpm: words ? Math.round(words * 600 / duration) / 10 : null,
    continuous: active.length > rms.length * 0.98,
  };
}
