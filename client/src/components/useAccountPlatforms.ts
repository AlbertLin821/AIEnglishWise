import { useEffect, useState } from 'react';
import { cachedPlatforms, fetchPlatforms, type WritingPlatformInfo } from '../accountsSession';

/** Account platforms for the signed-in Writing user. Null until known or when unavailable. */
export function useAccountPlatforms(): WritingPlatformInfo | null {
  const token = localStorage.getItem('token') ?? localStorage.getItem('studentToken');
  // Start from the last known answer so the switcher does not pop in after the page has painted.
  const [info, setInfo] = useState<WritingPlatformInfo | null>(() => (token ? cachedPlatforms() : null));
  useEffect(() => {
    if (!token) { setInfo(null); return; }
    let live = true;
    void fetchPlatforms(token).then(value => { if (live) setInfo(value); });
    return () => { live = false; };
  }, [token]);
  return info;
}

const reachable = (info: WritingPlatformInfo, key: string) => info.platforms.includes(key) || info.historyPlatforms.includes(key);

/** Shown only when the account can reach both platforms, read-only history included. */
export function hasBothPlatforms(info: WritingPlatformInfo | null) {
  return !!info && reachable(info, 'speaking') && reachable(info, 'writing');
}
