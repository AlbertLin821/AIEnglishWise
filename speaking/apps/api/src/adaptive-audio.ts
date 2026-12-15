// Browser recordings are decoded to mono 16 kHz PCM by prepareNkustAudio.
export function pauses(wav: Buffer) {
  const data = wav.indexOf('data', 12);
  if (data < 0 || wav.toString('ascii', 0, 4) !== 'RIFF') return null;
  const frames: number[] = [];
  for (let i = data + 8; i + 640 <= wav.length; i += 640) {
    let power = 0;
    for (let j = 0; j < 640; j += 2) power += wav.readInt16LE(i + j) ** 2;
    frames.push(Math.sqrt(power / 320));
  }
  const active = frames.map((rms) => rms > 330);
  const first = active.indexOf(true),
    last = active.lastIndexOf(true);
  if (first < 0 || last - first < 25) return null;
  let silent = 0;
  const gaps: number[] = [];
  for (let i = first; i <= last; i++) {
    if (!active[i]) silent++;
    else {
      if (silent >= 15) gaps.push(silent * 20);
      silent = 0;
    }
  }
  return {
    spanMs: (last - first + 1) * 20,
    internalLowEnergyGapsMs: gaps.slice(0, 100),
    source: '20ms PCM energy, threshold -40 dBFS. Gaps may be intentional; no pronunciation measurement.',
  };
}
