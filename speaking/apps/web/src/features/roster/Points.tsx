import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, StaffBadge, StaffDialog } from '@speakingwise/ui';

import type { Platform } from './roster-api';

/** What one platform has, in the words the summary and the dialog show. */
export interface PointsLine {
  platform: Platform;
  /** The points left, when the platform reports a number. */
  balance?: number;
  /** Said in place of a number, such as 「尚未同步」 or 「目前沿用老師的點數」. */
  state?: string;
  /** The whole sentence, for the dialog. */
  note: string;
  /** The id points are added to on that platform; null when none can be added there. */
  grantTo: string | null;
}

interface Props {
  /** Label of the row and title of the dialog: 「班級點數」 or 「點數」. */
  title: string;
  /** One line per platform; undefined while they load. */
  lines?: PointsLine[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  /** Adds points on one platform. The request id is reused when the same grant is retried. */
  grant: (platform: Platform, localId: string, amount: number, requestId: string) => Promise<unknown>;
  /** Reload the balances after a grant. */
  onGranted: () => Promise<unknown>;
}

/**
 * Points as one row of a settings panel: a short summary per platform in plain words, and a quiet
 * 「加點」 that opens the detail, where points are added.
 */
export function PointsRow({ title, lines, loading, failed, onRetry, grant, onGranted }: Props) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [amounts, setAmounts] = useState<Record<Platform, string>>({ speaking: '', writing: '' });
  const [message, setMessage] = useState<{ platform: Platform; ok: boolean } | null>(null);
  const [busy, setBusy] = useState<Platform | null>(null);
  // A retry of the same grant must reuse its request id so the platform grants it once.
  const requests = useRef<Partial<Record<Platform, { key: string; id: string }>>>({});

  const submit = async (event: FormEvent, platform: Platform, localId: string) => {
    event.preventDefault();
    const amount = Number(amounts[platform]);
    if (!Number.isInteger(amount) || amount < 1) return;
    const key = `${localId}:${amount}`;
    if (requests.current[platform]?.key !== key) requests.current[platform] = { key, id: crypto.randomUUID() };
    setBusy(platform);
    setMessage(null);
    try {
      await grant(platform, localId, amount, requests.current[platform]!.id);
      delete requests.current[platform];
      setAmounts((prev) => ({ ...prev, [platform]: '' }));
      setMessage({ platform, ok: true });
      await onGranted();
    } catch {
      setMessage({ platform, ok: false });
    } finally {
      setBusy(null);
    }
  };
  const close = () => {
    setOpen(false);
    setMessage(null);
  };

  return (
    <section className="roster-row" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="roster-row__label">{title}</h2>
      <div className="roster-row__body">
        {loading && <span role="status" className="staff-muted">{t('roster.loading')}</span>}
        {failed && (
          <>
            <span role="alert" className="staff-muted">{t('roster.loadFailed')}</span>
            <button type="button" className="staff-btn staff-btn--quiet staff-btn--compact" onClick={onRetry}>{t('roster.retry')}</button>
          </>
        )}
        {lines && (
          <>
            <ul className="roster-points roster-row__main">
              {lines.map((line) => (
                <li key={line.platform} data-points={line.platform}>
                  <span className="roster-points__platform">{t(`platform.${line.platform}`)}</span>
                  {line.state !== undefined || line.balance === undefined ? (
                    <span className="roster-points__value" data-quiet="true">{line.state ?? t('roster.points.unknown')}</span>
                  ) : (
                    <>
                      <span className="roster-points__value">{t('roster.points.balance', { count: line.balance })}</span>
                      {line.balance === 0 && <StaffBadge tone="warn">{t('roster.points.used')}</StaffBadge>}
                    </>
                  )}
                </li>
              ))}
            </ul>
            {lines.some((line) => line.grantTo) && (
              <button type="button" className="staff-btn staff-btn--quiet staff-btn--compact roster-row__end" aria-haspopup="dialog" onClick={() => setOpen(true)}>
                {t('roster.staff.grant')}
              </button>
            )}
          </>
        )}
      </div>
      <StaffDialog
        open={open && Boolean(lines)}
        title={title}
        busy={busy !== null}
        locale={i18n.language}
        onClose={close}
        footer={<Button variant="outline" disabled={busy !== null} onClick={close}>{t('roster.close')}</Button>}
      >
        <div>
          {(lines ?? []).map((line) => {
            const heading = <h3 className="roster-grant__title">{t(`platform.${line.platform}`)}</h3>;
            const note = <p className="roster-grant__note">{line.note}</p>;
            if (!line.grantTo) return <div key={line.platform} className="roster-grant">{heading}{note}</div>;
            const fieldId = `${id}-${line.platform}`;
            return (
              <form key={line.platform} className="roster-grant" onSubmit={(e) => void submit(e, line.platform, line.grantTo ?? '')}>
                {heading}
                {note}
                <div className="roster-grant__row">
                  <div className="staff-field">
                    <label className="staff-field__label" htmlFor={fieldId}>{t('roster.staff.grantAmount')}</label>
                    <input
                      id={fieldId}
                      className="staff-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      required
                      value={amounts[line.platform]}
                      onChange={(e) => setAmounts((prev) => ({ ...prev, [line.platform]: e.target.value.replace(/\D/g, '') }))}
                    />
                  </div>
                  <Button type="submit" variant="outline" disabled={busy !== null || !amounts[line.platform]}>{t('roster.staff.grant')}</Button>
                </div>
                {message?.platform === line.platform && (
                  <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'roster-grant__message' : 'roster-grant__message staff-field__error'}>
                    {message.ok ? t('roster.staff.granted') : t('roster.staff.grantFailed')}
                  </p>
                )}
              </form>
            );
          })}
        </div>
      </StaffDialog>
    </section>
  );
}
