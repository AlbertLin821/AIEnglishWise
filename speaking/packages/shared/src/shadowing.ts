/** One word of a model sentence after shadowing. `heard` is false when speech recognition did not pick it up. */
export interface ShadowWord { text: string; heard: boolean }
export interface ShadowResult { words: ShadowWord[]; heardCount: number; total: number }

const normalise = (word: string) => word.toLowerCase().replace(/[’‘]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');

/**
 * Lines up the words of a model sentence with what speech recognition heard, in order.
 * Words left unmatched are the ones to practise again. This measures recognition, not pronunciation.
 */
export function compareShadowing(target: string, transcript: string): ShadowResult {
  const display = target.split(/\s+/).filter(word => normalise(word));
  const expected = display.map(normalise);
  const heard = transcript.split(/\s+/).map(normalise).filter(Boolean);
  const n = expected.length, m = heard.length;
  const width = m + 1;
  const table = new Array<number>((n + 1) * width).fill(0);
  const at = (i: number, j: number) => table[i * width + j] ?? 0;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    table[i * width + j] = expected[i] === heard[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  }
  const matched = new Array<boolean>(n).fill(false);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (expected[i] === heard[j]) { matched[i] = true; i++; j++; }
    else if (at(i + 1, j) >= at(i, j + 1)) i++;
    else j++;
  }
  const words = display.map((text, i) => ({ text, heard: matched[i] === true }));
  return { words, heardCount: matched.filter(Boolean).length, total: n };
}
