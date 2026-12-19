import type { WritingPlatformInfo } from '../accountsSession';

/** Product names stay English in every UI language; only the surrounding copy is translated. */
const LABELS = {
  'zh-TW': { speaking: 'Speaking', writing: 'Writing', group: '切換平台', historyOnly: '僅查看紀錄' },
  en: { speaking: 'Speaking', writing: 'Writing', group: 'Switch platform', historyOnly: 'View records only' },
  vi: { speaking: 'Speaking', writing: 'Writing', group: 'Chuyển nền tảng', historyOnly: 'Chỉ xem hồ sơ' },
} as const;

export default function PlatformSwitch({ info, locale }: { info: WritingPlatformInfo; locale: string }) {
  const copy = LABELS[locale === 'en' || locale === 'vi' ? locale : 'zh-TW'];
  const speakingHref = info.role === 'STUDENT' ? '/speaking/' : '/speaking/teaching';
  const readOnly = (key: 'speaking' | 'writing') =>
    !info.platforms.includes(key) && info.historyPlatforms.includes(key) ? <small className="platform-switch-note"> ({copy.historyOnly})</small> : null;
  return (
    <div className="platform-switch" role="group" aria-label={copy.group}>
      {/* Writing first, Speaking second, on both platforms. */}
      <button type="button" aria-pressed="true">{copy.writing}{readOnly('writing')}</button>
      <button type="button" aria-pressed="false" onClick={() => window.location.assign(speakingHref)}>{copy.speaking}{readOnly('speaking')}</button>
    </div>
  );
}
