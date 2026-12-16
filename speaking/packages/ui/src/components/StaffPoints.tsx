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
        {locale === 'en' ? 'View credits' : locale === 'vi' ? 'Xem tín dụng' : '看點數'}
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
  const valid = Number.isSafeInteger(count) && count > 0 && count <= 2147483647;
  const unit = t('點', 'credits', 'lượt');
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>
          {t('老師帳號', 'Teacher account', 'Tài khoản giáo viên')}
          <select value={row?.id ?? ''} onChange={(e) => select(e.target.value)} required>
            <option value="">{t('請選擇帳號', 'Choose an account', 'Chọn tài khoản')}</option>
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.email}
              </option>
            ))}
          </select>
        </label>
        {row && (
          <>
            <p aria-live="polite">{row.name}</p>
            <label>
              {t('加值', 'Credits to add', 'Số lượt cần nạp')}
              <input
                required
                type="number"
                placeholder={t('輸入加值點數', 'Enter credits', 'Nhập số lượt')}
                min={1}
                step={1}
                max={2147483647}
                value={amount}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <p className="credit-preview" aria-live="polite" aria-atomic="true">
              <span>{t('當前', 'Current', 'Hiện tại')}: <strong>{row.remaining.toLocaleString(locale)} {unit}</strong></span>
              <span aria-hidden="true">→</span>
              <span>{t('加值後', 'After top-up', 'Sau khi nạp')}: <strong>{(row.remaining + (valid ? count : 0)).toLocaleString(locale)} {unit}</strong></span>
            </p>
            <footer>
              <small className="credit-cost">
                {valid
                  ? t('合計', 'Total', 'Tổng') + ' NT$' + (count * price).toLocaleString(locale)
                  : t('每點', 'Per credit', 'Mỗi lượt') + ' NT$' + price}
              </small>
              <button className="ct-add" type="submit" disabled={!valid || busy}>
                {t('確認加值', 'Confirm top-up', 'Xác nhận nạp')}
              </button>
            </footer>
          </>
        )}
      </fieldset>
    </form>
  );
}
