import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEventHandler,
  type ReactNode,
} from 'react';

/*
 * Small markup helpers for the staff page patterns. Plain CSS classes only (staff-patterns.css), so
 * the Writing app can render them too: it imports this file by its source path, the Speaking app
 * imports the same names from '@speakingwise/ui'.
 *
 * Text built in here follows the interface language: pass locale 'zh-TW' (default), 'en' or 'vi'.
 */

const text = (locale: string | undefined, zh: string, en: string, vi: string) =>
  locale === 'vi' ? vi : locale === 'en' ? en : zh;

const join = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/* ---------- Page header ---------- */

export interface StaffCrumb {
  label: string;
  /** Leave out for the current page (the last item). */
  href?: string;
}

export interface StaffPageHeaderProps {
  /** Text of the h1. Use the sidebar label of the page. */
  title: ReactNode;
  /** One muted line under the title. */
  description?: ReactNode;
  /** Drill-in pages: the path above the title, parent first. */
  breadcrumb?: StaffCrumb[];
  /** Buttons at the right. Put the primary action last; at most one primary. */
  actions?: ReactNode;
  /** Render a router link for a breadcrumb item. Defaults to a plain anchor. */
  link?: (href: string, label: string) => ReactNode;
  locale?: string;
  className?: string;
}

export function StaffPageHeader({ title, description, breadcrumb, actions, link, locale, className }: StaffPageHeaderProps) {
  return (
    <div className={join('staff-heading', className)}>
      <div className="staff-heading__text">
        {breadcrumb && breadcrumb.length > 0 && (
          <nav className="staff-crumbs" aria-label={text(locale, '所在位置', 'Breadcrumb', 'Vị trí')}>
            {breadcrumb.map((item, index) => (
              <Fragment key={index}>
                {index > 0 && <span aria-hidden="true">›</span>}
                {item.href ? (
                  link ? link(item.href, item.label) : <a href={item.href}>{item.label}</a>
                ) : (
                  <span aria-current="page">{item.label}</span>
                )}
              </Fragment>
            ))}
          </nav>
        )}
        <h1>{title}</h1>
        {description && <p className="staff-heading__desc">{description}</p>}
      </div>
      {actions && <div className="staff-heading__actions">{actions}</div>}
    </div>
  );
}

/* ---------- Status badge ---------- */

export type StaffTone = 'success' | 'warn' | 'danger' | 'info' | 'neutral';

export interface StaffBadgeProps {
  /** Tone by meaning. Keep the text short: 待覆核, 批改中, 已完成. */
  tone?: StaffTone;
  children: ReactNode;
  className?: string;
  title?: string;
}

export function StaffBadge({ tone = 'neutral', children, className, title }: StaffBadgeProps) {
  return (
    <span className={join('staff-badge', className)} data-tone={tone} title={title}>
      {children}
    </span>
  );
}

/* ---------- Empty state ---------- */

export interface StaffEmptyProps {
  /** What is missing, in a few words. */
  title: ReactNode;
  /** One sentence saying what to do. */
  description?: ReactNode;
  /** The button that does it. */
  action?: ReactNode;
  /** No border and background: use inside a table wrap or a panel. */
  plain?: boolean;
  className?: string;
}

export function StaffEmpty({ title, description, action, plain, className }: StaffEmptyProps) {
  return (
    <div className={join('staff-empty', plain && 'staff-empty--plain', className)}>
      <p className="staff-empty__title">{title}</p>
      {description && <p className="staff-empty__text">{description}</p>}
      {action && <div className="staff-empty__action">{action}</div>}
    </div>
  );
}

/* ---------- Pagination ---------- */

export interface PageWindow {
  /** Current page, 1-based, clamped to the pages that exist. */
  page: number;
  pageCount: number;
  /** 1-based number of the first and last row shown; both 0 when there are no rows. */
  from: number;
  to: number;
  /** Slice bounds for Array.prototype.slice. */
  start: number;
  end: number;
}

/** Works out which rows a page shows. Pure, so it can be used outside React as well. */
export function pageWindow(total: number, pageSize: number, page: number): PageWindow {
  const size = Math.max(1, Math.floor(pageSize) || 1);
  const count = Math.max(0, Math.floor(total) || 0);
  const pageCount = Math.max(1, Math.ceil(count / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (current - 1) * size;
  const end = Math.min(start + size, count);
  return { page: current, pageCount, from: count === 0 ? 0 : start + 1, to: end, start, end };
}

/** "第 1–25 筆，共 49 筆" in the interface language. */
export function pageRangeText(locale: string | undefined, from: number, to: number, total: number): string {
  return text(locale, `第 ${from}–${to} 筆，共 ${total} 筆`, `${from}–${to} of ${total}`, `${from}–${to} trên ${total}`);
}

export interface StaffPagerProps {
  /** 1-based. */
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  locale?: string;
  /** By default nothing is rendered when everything fits on one page. */
  always?: boolean;
  className?: string;
}

export function StaffPager({ page, pageSize, total, onPage, locale, always, className }: StaffPagerProps) {
  const win = pageWindow(total, pageSize, page);
  if (!always && win.pageCount <= 1) return null;
  return (
    <nav className={join('staff-pager', className)} aria-label={text(locale, '分頁', 'Pagination', 'Phân trang')}>
      <p className="staff-pager__range" aria-live="polite">
        {pageRangeText(locale, win.from, win.to, Math.max(0, Math.floor(total) || 0))}
      </p>
      <div className="staff-pager__buttons">
        <button type="button" className="staff-btn staff-btn--compact" disabled={win.page <= 1} onClick={() => onPage(win.page - 1)}>
          {text(locale, '上一頁', 'Previous', 'Trước')}
        </button>
        <button type="button" className="staff-btn staff-btn--compact" disabled={win.page >= win.pageCount} onClick={() => onPage(win.page + 1)}>
          {text(locale, '下一頁', 'Next', 'Sau')}
        </button>
      </div>
    </nav>
  );
}

export interface Pagination<T> extends PageWindow {
  /** The rows of the current page. */
  pageItems: T[];
  total: number;
  pageSize: number;
  setPage: (page: number) => void;
  /** Spread into <StaffPager {...pager} locale={...} />. */
  pager: Pick<StaffPagerProps, 'page' | 'pageSize' | 'total' | 'onPage'>;
}

/**
 * Client-side paging for a list that is already in memory. The spec paginates at 25 once a list is
 * longer than about 30 rows. When the list shrinks (a filter, a delete) the page is pulled back into
 * range; call setPage(1) yourself when a filter changes and you want to start from the top.
 */
export function usePagination<T>(items: readonly T[], pageSize = 25): Pagination<T> {
  const [requested, setPage] = useState(1);
  const total = items.length;
  const win = pageWindow(total, pageSize, requested);
  useEffect(() => {
    if (win.page !== requested) setPage(win.page);
  }, [win.page, requested]);
  const pageItems = useMemo(() => items.slice(win.start, win.end), [items, win.start, win.end]);
  return {
    ...win,
    pageItems,
    total,
    pageSize,
    setPage,
    pager: { page: win.page, pageSize, total, onPage: setPage },
  };
}

/* ---------- Form field ---------- */

export interface StaffFieldProps {
  label: ReactNode;
  /** id of the control inside, so the label focuses it. Help and error get `${htmlFor}-help` / `-error`. */
  htmlFor?: string;
  /** Shows the word 必填 after the label. Also set `required` on the control itself. */
  required?: boolean;
  /** Muted line under the control. */
  help?: ReactNode;
  /** Replaces the help line. Write it in the interface language, next to the field. */
  error?: ReactNode;
  children: ReactNode;
  locale?: string;
  className?: string;
}

export function StaffField({ label, htmlFor, required, help, error, children, locale, className }: StaffFieldProps) {
  return (
    <div className={join('staff-field', className)}>
      <label className="staff-field__label" htmlFor={htmlFor}>
        {label}
        {required && <span className="staff-field__required">{text(locale, '必填', 'Required', 'Bắt buộc')}</span>}
      </label>
      {children}
      {error ? (
        <p className="staff-field__error" role="alert" id={htmlFor ? `${htmlFor}-error` : undefined}>
          {error}
        </p>
      ) : help ? (
        <p className="staff-field__help" id={htmlFor ? `${htmlFor}-help` : undefined}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- Stat tiles ---------- */

export interface StaffStat {
  label: string;
  value: number | string;
  /** Small line under the number. */
  note?: string;
  /** Color of a non-zero number. Leave out for ink. */
  tone?: 'warn' | 'danger' | 'success';
  /** Plain link (a full navigation). Inside the app prefer onClick with the router's navigate(). */
  href?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
}

const isZero = (value: number | string) => value === 0 || value === '0' || value === '';

/** A row of numbers for dashboards. A tile whose value is zero stays quiet (muted, lighter). */
export function StaffStats({ items, label, className }: {
  items: StaffStat[];
  /** Accessible name of the group. */
  label?: string;
  className?: string;
}) {
  return (
    <div className={join('staff-stats', className)} role="group" aria-label={label}>
      {items.map((item, index) => {
        const zero = isZero(item.value);
        const inner = (
          <>
            <span className="staff-stat__value">{item.value}</span>
            <span className="staff-stat__label">{item.label}</span>
            {item.note && <span className="staff-stat__note">{item.note}</span>}
          </>
        );
        if (item.href) return <a key={index} className="staff-stat" href={item.href} data-zero={zero} data-tone={item.tone}>{inner}</a>;
        if (item.onClick) return <button key={index} type="button" className="staff-stat" onClick={item.onClick} data-zero={zero} data-tone={item.tone}>{inner}</button>;
        return <div key={index} className="staff-stat" data-zero={zero} data-tone={item.tone}>{inner}</div>;
      })}
    </div>
  );
}

/* ---------- Dialog ---------- */

export interface StaffDialogProps {
  open: boolean;
  title: ReactNode;
  /** Called by the close button, the Esc key and a click on 取消 that you wire to it. */
  onClose: () => void;
  children: ReactNode;
  /** Buttons, right-aligned: 取消 first, the action last. */
  footer?: ReactNode;
  /** 880px instead of 560px, for editors. */
  wide?: boolean;
  /** While true the dialog cannot be closed with Esc or the close button. */
  busy?: boolean;
  /** Wraps body and footer in a form, so Enter submits and a type="submit" button works. */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  /** Adds class staff-confirm: the footer's danger button becomes the filled red confirm button. */
  confirm?: boolean;
  locale?: string;
  className?: string;
}

/**
 * The one dialog of the staff product: title and close button, scrolling body, footer.
 * A native <dialog> opened with showModal(), so the browser handles the focus trap, Esc and the
 * backdrop, and focus goes back to the opener when it closes. Content is only rendered while open.
 * Focus starts on the first field of the body (or on the element marked data-autofocus); a
 * dialog without a field starts on its first footer button, which is 取消.
 */
export function StaffDialog({ open, title, onClose, children, footer, wide, busy = false, onSubmit, confirm, locale, className }: StaffDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const previous = document.activeElement as HTMLElement | null;
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
    // Where the keyboard starts. showModal() picks the first focusable element, which is the close
    // button, and React's autoFocus runs before the dialog is open, so it has no effect here.
    // Order: an element marked data-autofocus, else the first field of the body, else the first
    // footer button, which is 取消 (so Enter never confirms by accident). With none of these the
    // close button keeps the focus.
    const start = dialog.querySelector<HTMLElement>('[data-autofocus]')
      ?? dialog.querySelector<HTMLElement>('.staff-dialog__body input:not([type="hidden"]):not(:disabled), .staff-dialog__body select:not(:disabled), .staff-dialog__body textarea:not(:disabled)')
      ?? dialog.querySelector<HTMLElement>('.staff-dialog__footer button:not(:disabled)');
    start?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);

  const body = (
    <>
      <div className="staff-dialog__body">{children}</div>
      {footer && <div className="staff-dialog__footer">{footer}</div>}
    </>
  );

  return (
    <dialog
      ref={ref}
      className={join('staff-dialog', wide && 'staff-dialog--wide', confirm && 'staff-confirm', className)}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      {open && (
        <>
          <div className="staff-dialog__header">
            <h2 className="staff-dialog__title" id={`${id}-title`}>{title}</h2>
            <button type="button" className="staff-dialog__close" aria-label={text(locale, '關閉', 'Close', 'Đóng')} disabled={busy} onClick={onClose}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <path d="m3.5 3.5 9 9m0-9-9 9" />
              </svg>
            </button>
          </div>
          {onSubmit ? <form onSubmit={onSubmit}>{body}</form> : body}
        </>
      )}
    </dialog>
  );
}
