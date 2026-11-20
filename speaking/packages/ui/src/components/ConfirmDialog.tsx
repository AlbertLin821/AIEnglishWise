import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button.js';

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
    className="m-auto w-[calc(100vw-2rem)] max-w-sm rounded-lg border border-line bg-white p-6 text-ink backdrop:bg-ink/40">
    <h2 id={`${id}-title`} className="text-xl font-semibold">{title}</h2>
    <div id={`${id}-description`} className="mt-4 break-words text-sm text-ink-soft">{children}</div>
    <div className="mt-6 flex flex-wrap justify-end gap-3">
      {!confirmFirst && cancel}<Button variant="danger" disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>{confirmFirst && cancel}
    </div>
  </dialog>;
}
