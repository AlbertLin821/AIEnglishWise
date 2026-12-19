/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@astryxdesign/core/Button';

export type ConfirmOptions = {
  message: string;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  confirmFirst?: boolean;
  focusCancel?: boolean;
};

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

type PendingConfirm = ConfirmOptions & { resolve: (result: boolean) => void };

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    const normalized = typeof options === 'string' ? { message: options } : options;
    return new Promise<boolean>((resolve) => {
      setPending({ ...normalized, resolve });
    });
  }, []);

  const close = useCallback((result: boolean) => {
    setPending((current) => {
      current?.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!pending) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    // A destructive confirmation starts on 取消, like the Speaking ConfirmDialog, so Enter never
    // deletes by accident. Pass focusCancel explicitly to choose otherwise.
    ((pending.focusCancel ?? pending.tone === 'danger') ? cancelButtonRef : confirmButtonRef).current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [pending, close]);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {pending ? (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby={pending.title ? 'confirm-dialog-title' : undefined}
          aria-describedby="confirm-dialog-desc"
        >
          <div className="card modal-card modal-card--sm" ref={dialogRef}>
            {pending.title ? (
              <h3 id="confirm-dialog-title" className="mb-sm">{pending.title}</h3>
            ) : null}
            <p id="confirm-dialog-desc" className="text-secondary mb-lg text-pre-wrap">
              {pending.message}
            </p>
            {/* staff-btn classes are styled by staff-patterns.css on staff pages; student pages keep the Astryx look. */}
            <div className="modal-actions">
              {pending.confirmFirst ? null : <Button ref={cancelButtonRef} label={pending.cancelLabel ?? '取消'} className="ww-astryx-action staff-btn" onClick={() => close(false)} />}
              <Button
                ref={confirmButtonRef}
                type="button"
                label={pending.confirmLabel ?? '確定'}
                variant={pending.tone === 'danger' ? 'destructive' : 'primary'}
                className={`ww-astryx-action staff-btn ${pending.tone === 'danger' ? 'staff-btn--danger-solid' : 'staff-btn--primary'}`}
                onClick={() => close(true)}
              />
              {pending.confirmFirst ? <Button ref={cancelButtonRef} label={pending.cancelLabel ?? '取消'} className="ww-astryx-action staff-btn" onClick={() => close(false)} /> : null}
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used within a ConfirmProvider');
  }
  return ctx;
}
