import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ErrorState, Field, LoadingState } from '@speakingwise/ui';

import { creditApi, type ClassDetail, type Platform } from './roster-api';

const PLATFORMS: Platform[] = ['speaking', 'writing'];

export const classCreditsKey = (detail: Pick<ClassDetail, 'id' | 'speakingLocalId' | 'writingLocalId'>) =>
  ['roster', 'class-credits', detail.id, detail.speakingLocalId, detail.writingLocalId] as const;

/** Admin only. Class activity credits stay on each platform, addressed by the class's local id there. */
export function RosterClassCredits({ detail }: { detail: ClassDetail }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [amounts, setAmounts] = useState<Record<Platform, string>>({ speaking: '', writing: '' });
  const [message, setMessage] = useState<{ platform: Platform; ok: boolean } | null>(null);
  const [busy, setBusy] = useState<Platform | null>(null);
  // A retry of the same grant must reuse its request id so the platform grants it once.
  const requests = useRef<Partial<Record<Platform, { key: string; id: string }>>>({});

  const balances = useQuery({ queryKey: classCreditsKey(detail), queryFn: () => creditApi.classBalances(detail) });

  const grant = async (event: FormEvent, platform: Platform, localId: string) => {
    event.preventDefault();
    const amount = Number(amounts[platform]);
    if (!Number.isInteger(amount) || amount < 1) return;
    const key = `${localId}:${amount}`;
    if (requests.current[platform]?.key !== key) requests.current[platform] = { key, id: crypto.randomUUID() };
    setBusy(platform);
    setMessage(null);
    try {
      await creditApi.grantClass(platform, localId, amount, requests.current[platform]!.id);
      delete requests.current[platform];
      setAmounts((prev) => ({ ...prev, [platform]: '' }));
      setMessage({ platform, ok: true });
      await client.invalidateQueries({ queryKey: ['roster', 'class-credits', detail.id] });
    } catch {
      setMessage({ platform, ok: false });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="class-credits" className="flex flex-col gap-3">
      <h3 id="class-credits" className="text-sm font-semibold text-ink">{t('roster.classCredits.title')}</h3>
      {balances.isPending && <LoadingState label={t('roster.loading')} />}
      {balances.isError && <ErrorState title={t('roster.loadFailed')} retryLabel={t('roster.retry')} onRetry={() => void balances.refetch()} />}
      {balances.data && (
        <div className="grid gap-4 sm:grid-cols-2">
          {PLATFORMS.map((platform) => {
            const localId = platform === 'speaking' ? detail.speakingLocalId : detail.writingLocalId;
            const open = detail.platforms.includes(platform);
            const balance = balances.data[platform];
            if (!localId) {
              return (
                <div key={platform} className="flex flex-col gap-2 rounded-md border border-line p-3">
                  <p className="text-sm font-semibold text-ink">{t(`platform.${platform}`)}</p>
                  <p className="text-sm text-ink-soft">{open ? t('roster.classCredits.notSynced') : t('roster.classCredits.platformOff')}</p>
                </div>
              );
            }
            return (
              <form key={platform} onSubmit={(e) => void grant(e, platform, localId)} className="flex flex-col gap-2 rounded-md border border-line p-3">
                <p className="text-sm font-semibold text-ink">{t(`platform.${platform}`)}</p>
                {!open && <p className="text-sm text-ink-soft">{t('roster.classCredits.platformOff')}</p>}
                <p className="text-sm text-ink-soft">
                  {balance === undefined
                    ? t('roster.staff.balanceUnknown')
                    : balance === null
                      ? t('roster.classCredits.usingTeacher')
                      : t('roster.classCredits.balance', { count: balance })}
                </p>
                <Field
                  label={t('roster.staff.grantAmount')}
                  type="text"
                  inputMode="numeric"
                  required
                  value={amounts[platform]}
                  onChange={(e) => setAmounts((prev) => ({ ...prev, [platform]: e.target.value.replace(/\D/g, '') }))}
                />
                <Button type="submit" size="sm" disabled={busy !== null || !amounts[platform]}>{t('roster.staff.grant')}</Button>
                {message?.platform === platform && (
                  <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm text-ink' : 'text-sm text-danger'}>
                    {message.ok ? t('roster.staff.granted') : t('roster.staff.grantFailed')}
                  </p>
                )}
              </form>
            );
          })}
        </div>
      )}
    </section>
  );
}
