import { Agent, fetch as campusFetch, type RequestInit as CampusInit } from 'undici';

export const NKUST_BASE_URL = 'https://www.iai.nkust.edu.tw/aihub/v1';

// Limit connection setup only. Once connected, the caller's inference deadline still applies.
const campusAgent = new Agent({ connect: { timeout: 3000 } });

export function writingAiFetch(input: string | URL, init?: RequestInit) {
  const url = new URL(input);
  if (url.hostname !== 'www.iai.nkust.edu.tw') return globalThis.fetch(input, init);
  // Node 26's built-in fetch uses a different dispatcher API. Pair the agent
  // with fetch from the same undici package for campus JSON requests.
  return campusFetch(input, { ...init, dispatcher: campusAgent } as CampusInit);
}
