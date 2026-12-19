import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button.js';

/*
 * Confirmation before a dangerous action. Uses the shared dialog classes of staff-patterns.css
 * (.staff-dialog.staff-confirm): the danger button in its footer is the only filled red button.
 */
export function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel, confirmFirst = false, busy = false, onConfirm, onCancel }: {
  open: boolean; title: string; children: ReactNode; confirmLabel: string; cancelLabel: string;
  confirmFirst?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal(); cancelRef.current?.focus();
    return () => { dialog.close(); if (previous?.isConnected) previous.focus(); };
  }, [open, confirmFirst]);
  const cancel = <Button ref={cancelRef} variant="outline" disabled={busy} onClick={onCancel}>{cancelLabel}</Button>;
  return <dialog ref={ref} tabIndex={-1} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}
    onKeyDownCapture={event => {
      if (event.key !== 'Tab') return;
      const elements = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]') ?? []).filter(element => element.getClientRects().length > 0);
      event.preventDefault();
      if (!elements.length) { ref.current?.focus(); return; }
      const index = elements.indexOf(document.activeElement as HTMLElement);
      elements[(index + (event.shiftKey ? -1 : 1) + elements.length) % elements.length]?.focus();
    }}
    className="staff-dialog staff-confirm">
    <div className="staff-dialog__header"><h2 id={`${id}-title`} className="staff-dialog__title">{title}</h2></div>
    <div id={`${id}-description`} className="staff-dialog__body">{children}</div>
    <div className="staff-dialog__footer">
      {!confirmFirst && cancel}<Button variant="danger" disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>{confirmFirst && cancel}
    </div>
  </dialog>;
}
