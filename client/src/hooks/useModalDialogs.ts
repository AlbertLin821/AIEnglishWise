import { useEffect } from 'react';

// Existing authoring dialogs share the Dialog keyboard contract without changing their forms.
export function useModalDialogs() {
  useEffect(() => {
    const opened = new Map<HTMLElement, HTMLElement | null>();
    const selector = '.modal-overlay[role="dialog"]:not([aria-describedby="confirm-dialog-desc"]):not([aria-labelledby="student-confirm-title"])';
    const controls = (dialog: HTMLElement) => Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
    )).filter(item => item.getClientRects().length && !item.closest('[hidden], [inert]'));
    let restoreOverflow: string | null = null;
    const sync = () => {
      for (const [dialog, previous] of opened) {
        if (!dialog.isConnected) { opened.delete(dialog); if (previous?.isConnected) previous.focus(); }
      }
      document.querySelectorAll<HTMLElement>(selector).forEach(dialog => {
        if (opened.has(dialog)) return;
        opened.set(dialog, document.activeElement as HTMLElement | null);
        dialog.tabIndex = -1;
        (controls(dialog)[0] ?? dialog).focus();
      });
      if (opened.size && restoreOverflow === null) { restoreOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
      if (!opened.size && restoreOverflow !== null) { document.body.style.overflow = restoreOverflow; restoreOverflow = null; }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('[data-modal-menu="true"]')) return;
      const dialog = Array.from(document.querySelectorAll<HTMLElement>(selector)).at(-1);
      if (!dialog || document.querySelector('[aria-describedby="confirm-dialog-desc"]')) return;
      const items = controls(dialog);
      if (event.key === 'Escape') {
        const close = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(button =>
          /^(取消|關閉|返回修改|Cancel|Close|Back to edit)$/i.test(button.textContent?.trim() ?? '') && !button.disabled,
        );
        if (close) { event.preventDefault(); event.stopPropagation(); close.click(); }
      } else if (event.key === 'Tab') {
        const index = items.indexOf(document.activeElement as HTMLElement);
        if (!items.length) { event.preventDefault(); dialog.focus(); }
        else if (index < 0 || event.shiftKey && index === 0 || !event.shiftKey && index === items.length - 1) {
          event.preventDefault(); items[event.shiftKey ? items.length - 1 : 0].focus();
        }
      }
    };
    const focusInside = (event: FocusEvent) => {
      if ((event.target as HTMLElement).closest('[data-modal-menu="true"]')) return;
      const dialog = Array.from(document.querySelectorAll<HTMLElement>(selector)).at(-1);
      if (dialog && !dialog.contains(event.target as Node) && !document.querySelector('[aria-describedby="confirm-dialog-desc"]')) (controls(dialog)[0] ?? dialog).focus();
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('keydown', handleKey);
    document.addEventListener('focusin', focusInside);
    sync();
    return () => {
      observer.disconnect(); document.removeEventListener('keydown', handleKey); document.removeEventListener('focusin', focusInside);
      if (restoreOverflow !== null) document.body.style.overflow = restoreOverflow;
    };
  }, []);
}
