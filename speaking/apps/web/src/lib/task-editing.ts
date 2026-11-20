/** Match unchanged lines first so insertion and deletion do not move timing or media to another line. */
export function reconcileTaskLines<T extends { text: string }>(
  previous: readonly T[],
  value: string,
  create: (text: string, position: number) => T,
  sequence: (item: T, position: number) => T,
): T[] {
  const lines = value.split('\n');
  const used = new Set<number>();
  const matches = lines.map(text => {
    const index = previous.findIndex((item, candidate) => !used.has(candidate) && item.text === text);
    if (index >= 0) used.add(index);
    return index;
  });
  return lines.map((text, position) => {
    let index = matches[position]!;
    if (index < 0) {
      const left = matches.slice(0, position).filter(match => match >= 0).at(-1) ?? -1;
      const right = matches.slice(position + 1).find(match => match >= 0) ?? previous.length;
      const candidates = previous.map((_, candidate) => candidate).filter(candidate => !used.has(candidate) && candidate > left && candidate < right);
      index = candidates.includes(position) ? position : candidates[0] ?? -1;
      if (index >= 0) used.add(index);
    }
    return sequence(index >= 0 ? { ...previous[index]!, text } : create(text, position), position);
  });
}
