import { useEffect, useRef, type ReactNode } from 'react';
export function StaffPoints({
  locale,
  open,
  show,
  close,
  children,
  busy = false,
}: {
  locale: string;
  open: boolean;
  show: () => void;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
  }, [open]);
  const title =
    locale === 'en' ? 'Staff credits' : locale === 'vi' ? 'Tín dụng giáo viên' : '教職員點數';
  return (
    <>
      <button className="ct-money" type="button" aria-haspopup="dialog" onClick={show}>
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9.5" />
          <path d="M12 5.7v12.6M15 8H10.8a2 2 0 0 0 0 4h2.4a2 2 0 0 1 0 4H9" />
        </svg>
        {title}
      </button>
      {open && (
        <dialog
          ref={ref}
          className="ct-dialog"
          aria-label={title}
          onClose={close}
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <header>
            <h2>{title}</h2>
            <button
              type="button"
              disabled={busy}
              aria-label={locale === 'en' ? 'Close' : locale === 'vi' ? 'Đóng' : '關閉'}
              onClick={() => ref.current?.close()}
            >
              ×
            </button>
          </header>
          {children}
        </dialog>
      )}
    </>
  );
}

export function StaffGrant({
  locale,
  rows,
  id,
  amount,
  price,
  busy,
  select,
  change,
  submit,
}: {
  locale: string;
  rows: { id: string; name: string; email: string; remaining: number }[];
  id: string;
  amount: string;
  price: number;
  busy: boolean;
  select: (id: string) => void;
  change: (v: string) => void;
  submit: (e: import('react').FormEvent<HTMLFormElement>) => void;
}) {
  const t = (zh: string, en: string, vi: string) =>
    locale === 'en' ? en : locale === 'vi' ? vi : zh;
  const row = rows.find((r) => r.id === id);
  const count = Number(amount);
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>
          {t('授課老師', 'Teacher', 'Giáo viên')}
          <select value={row?.id ?? ''} onChange={(e) => select(e.target.value)} required>
            <option value="">{t('請選擇老師', 'Choose a teacher', 'Chọn giáo viên')}</option>
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.email})
              </option>
            ))}
          </select>
        </label>
        {row && (
          <>
            <p>{row.email}</p>
            <p>
              {t('目前點數', 'Current credits', 'Số lượt hiện tại')} ·{' '}
              <strong className="text-xl tabular">{row.remaining}</strong>
            </p>
            <label>
              {t('加值次數', 'Credits to add', 'Số lượt cần nạp')}
              <input
                required
                type="number"
                placeholder={t('輸入加值次數', 'Enter credits', 'Nhập số lượt')}
                min={1}
                step={1}
                max={2147483647}
                value={amount}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <p aria-live="polite">
              {Number.isSafeInteger(count) && count > 0
                ? row.remaining +
                  ' + ' +
                  count +
                  ' → ' +
                  (row.remaining + count) +
                  ' · ' + t('合計', 'Total', 'Tổng') + ' NT$' +
                  (count * price).toLocaleString()
                : t('每次', 'Per credit', 'Mỗi lượt') + ' NT$' + price}
            </p>
            <footer>
              <button className="ct-add" type="submit" disabled={!Number.isSafeInteger(count) || count < 1 || count > 2147483647 || busy}>
                {t('確認加值', 'Confirm top-up', 'Xác nhận nạp')}
              </button>
            </footer>
          </>
        )}
      </fieldset>
    </form>
  );
}
