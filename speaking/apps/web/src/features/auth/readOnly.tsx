import { useTranslation } from 'react-i18next';

import { isHistoryOnly } from '../../lib/accounts';
import { useSession } from '../../lib/session';

/** True when Speaking is history only for the signed-in account: past work is readable, nothing new can start. */
export function useSpeakingReadOnly(): boolean {
  return useSession((state) => isHistoryOnly(state.identity, 'speaking'));
}

/** Persistent notice on every Speaking page while Speaking is read-only. */
export function ReadOnlyBanner() {
  const { t } = useTranslation();
  if (!useSpeakingReadOnly()) return null;
  return (
    <p role="status" data-read-only className="mb-4 rounded-md border border-line bg-brand-lighter px-4 py-3 text-sm text-ink">
      {t('platform.readOnlyNotice')}
    </p>
  );
}
