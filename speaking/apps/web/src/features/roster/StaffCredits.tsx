import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ErrorState, Field, LoadingState } from '@speakingwise/ui';

import { creditApi, type Platform, type Staff } from './roster-api';

const PLATFORMS: Platform[] = ['speaking', 'writing'];

/** AI credits stay on each platform, so each balance and grant goes to that platform's own API. */
export function StaffCredits({ staff }: { staff: Staff }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [amounts, setAmounts] = useState<Record<Platform, string>>({ speaking: '', writing: '' });
  const [message, setMessage] = useState<{ platform: Platform; ok: boolean } | null>(null);
  const [busy, setBusy] = useState<Platform | null>(null);
  // A retry of the same grant must reuse its request id so the platform grants it once.
  const requests = useRef<Partial<Record<Platform, { key: string; id: string }>>>({});

  const balances = useQuery({
    queryKey: ['roster', 'credits', staff.id, staff.speakingLocalId, staff.writingLocalId],
    queryFn: () => creditApi.balances(staff),
  });

  const grant = async (event: FormEvent, platform: Platform, localId: string) => {
    event.preventDefault();
    const amount = Number(amounts[platform]);
    if (!Number.isInteger(amount) || amount < 1) return;
    const key = `${localId}:${amount}`;
    if (requests.current[platform]?.key !== key) requests.current[platform] = { key, id: crypto.randomUUID() };
    setBusy(platform);
    setMessage(null);
    try {
      await creditApi.grant(platform, localId, amount, requests.current[platform]!.id);
      delete requests.current[platform];
      setAmounts((prev) => ({ ...prev, [platform]: '' }));
      setMessage({ platform, ok: true });
      await client.invalidateQueries({ queryKey: ['roster', 'credits', staff.id] });
    } catch {
      setMessage({ platform, ok: false });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="staff-credits" className="flex flex-col gap-3">
      <h3 id="staff-credits" className="text-sm font-semibold text-ink">{t('roster.staff.credits')}</h3>
      {balances.isPending && <LoadingState label={t('roster.loading')} />}
      {balances.isError && <ErrorState title={t('roster.loadFailed')} retryLabel={t('roster.retry')} onRetry={() => void balances.refetch()} />}
      {balances.data && (
        <div className="grid gap-4 sm:grid-cols-2">
          {PLATFORMS.map((platform) => {
            const localId = platform === 'speaking' ? staff.speakingLocalId : staff.writingLocalId;
            const enabled = platform === 'speaking' ? staff.speakingEnabled : staff.writingEnabled;
            const balance = balances.data[platform];
            return (
              <form key={platform} onSubmit={(e) => void grant(e, platform, localId ?? '')} className="flex flex-col gap-2 rounded-md border border-line p-3">
                <p className="text-sm font-semibold text-ink">{t(`platform.${platform}`)}</p>
                {!enabled || !localId ? (
                  <p className="text-sm text-ink-soft">{enabled ? t('roster.staff.notSynced') : t('roster.staff.platformOff')}</p>
                ) : (
                  <>
                    <p className="text-sm text-ink-soft">{balance === null ? t('roster.staff.balanceUnknown') : t('roster.staff.balance', { count: balance })}</p>
                    <Field label={t('roster.staff.grantAmount')} type="text" inputMode="numeric" required value={amounts[platform]} onChange={(e) => setAmounts((prev) => ({ ...prev, [platform]: e.target.value.replace(/\D/g, '') }))} />
                    <Button type="submit" size="sm" disabled={busy !== null || !amounts[platform]}>{t('roster.staff.grant')}</Button>
                    {message?.platform === platform && (
                      <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm text-ink' : 'text-sm text-danger'}>
                        {message.ok ? t('roster.staff.granted') : t('roster.staff.grantFailed')}
                      </p>
                    )}
                  </>
                )}
              </form>
            );
          })}
        </div>
      )}
    </section>
  );
}
