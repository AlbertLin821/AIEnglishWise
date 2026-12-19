import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  establishWritingSession,
  isHistoryOnly,
  platformSwitchEntries,
  writingHome,
  type AccountIdentity,
  type PlatformKey,
} from '../../lib/accounts';
import { getAccessToken, refreshSession } from '../../lib/api';

/** Product names: the switcher shows them in English in every UI language. */
const LABEL = { speaking: 'Speaking', writing: 'Writing' } as const;

/**
 * Top-left platform switcher. Shows the platforms the account is enabled on plus read-only
 * history ones (marked), and hides itself when there is just one.
 */
export function PlatformSwitcher({ identity, current }: { identity: AccountIdentity | null; current: PlatformKey }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<PlatformKey | null>(null);
  const [failed, setFailed] = useState(false);
  // Writing first, Speaking second, on both platforms.
  const entries = [...platformSwitchEntries(identity)].sort((a, b) => Number(a !== 'writing') - Number(b !== 'writing'));
  if (!identity || entries.length === 0) return null;

  async function open(target: PlatformKey) {
    if (target === current || busy || !identity) return;
    setBusy(target);
    setFailed(false);
    try {
      if (target === 'speaking') {
        window.location.assign(identity.role === 'STUDENT' ? '/speaking/' : '/speaking/teaching');
        return;
      }
      const token = getAccessToken() ?? (await refreshSession())?.accessToken;
      if (!token) throw new Error('no session');
      const home = writingHome(await establishWritingSession(token, async () => (await refreshSession())?.accessToken ?? null));
      // Writing reads this on its first paint, so its switcher is there at once instead of after a request.
      localStorage.setItem('accountPlatforms', JSON.stringify({ platforms: identity.platforms, historyPlatforms: identity.historyPlatforms ?? [], role: identity.role }));
      window.location.assign(home);
    } catch {
      setFailed(true);
      setBusy(null);
    }
  }

  return (
    <div className="platform-switch" role="group" aria-label={t('platform.switchLabel')}>
      {entries.map((key) => (
        <button key={key} type="button" aria-pressed={key === current} disabled={busy !== null} onClick={() => void open(key)}>
          {LABEL[key]}
          {isHistoryOnly(identity, key) && <small className="ml-1 text-xs text-ink-soft">({t('platform.historyOnly')})</small>}
        </button>
      ))}
      {failed && <p role="alert" className="px-2 text-sm text-danger">{t('platform.switchFailed')}</p>}
    </div>
  );
}
