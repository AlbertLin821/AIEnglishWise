import { Agent } from 'undici';

export const NKUST_BASE_URL = 'https://www.iai.nkust.edu.tw/aihub/v1';

// Limit connection setup only. Once connected, the caller's inference deadline still applies.
const campusAgent = new Agent({ connect: { timeout: 3000 } });

export function writingAiFetch(input: string | URL | Request, init?: RequestInit) {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname !== 'www.iai.nkust.edu.tw') return globalThis.fetch(input, init);
  const options = { ...init, dispatcher: campusAgent };
  return globalThis.fetch(input, options);
}
