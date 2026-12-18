import { useEffect, useState } from 'react';
import { fetchPlatforms, type WritingPlatformInfo } from '../accountsSession';

const LABELS = {
  'zh-TW': { speaking: '口說', writing: '寫作', group: '切換平台', historyOnly: '僅查看紀錄' },
  en: { speaking: 'Speaking', writing: 'Writing', group: 'Switch platform', historyOnly: 'View records only' },
  vi: { speaking: 'Nói', writing: 'Viết', group: 'Chuyển nền tảng', historyOnly: 'Chỉ xem hồ sơ' },
} as const;

/** Account platforms for the signed-in Writing user. Null until known or when unavailable. */
export function useAccountPlatforms(): WritingPlatformInfo | null {
  const [info, setInfo] = useState<WritingPlatformInfo | null>(null);
  const token = localStorage.getItem('token') ?? localStorage.getItem('studentToken');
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

export default function PlatformSwitch({ info, locale }: { info: WritingPlatformInfo; locale: string }) {
  const copy = LABELS[locale === 'en' || locale === 'vi' ? locale : 'zh-TW'];
  const speakingHref = info.role === 'STUDENT' ? '/speaking/' : '/speaking/teaching';
  const readOnly = (key: 'speaking' | 'writing') =>
    !info.platforms.includes(key) && info.historyPlatforms.includes(key) ? <small className="platform-switch-note"> ({copy.historyOnly})</small> : null;
  return (
    <div className="platform-switch" role="group" aria-label={copy.group}>
      <button type="button" onClick={() => window.location.assign(speakingHref)}>{copy.speaking}{readOnly('speaking')}</button>
      <button type="button" aria-pressed="true">{copy.writing}{readOnly('writing')}</button>
    </div>
  );
}
