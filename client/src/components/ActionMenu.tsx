import { useAnchoredMenu } from '../hooks/useAnchoredMenu';
import { MoreVertical } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useId } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';

type ActionMenuProps = {
  children: ReactNode;
  label?: string;
  context?: string;
};

export default function ActionMenu({ children, label, context }: ActionMenuProps) {
  const { interfaceLocale } = useTeacherLocale();
  label ??= interfaceLocale === 'vi' ? 'Thao tác' : interfaceLocale === 'en' ? 'Actions' : '操作';
  const [open, setOpen] = useState(false);
  const focusLast = useRef(false);
  const focusFirstItem = useCallback((panel: HTMLDivElement) => {
    panel.querySelectorAll<HTMLElement>('button, a[href]').forEach(item => {
      item.setAttribute('role', 'menuitem');
      item.tabIndex = -1;
    });
    const items = panel.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)');
    items[focusLast.current ? items.length - 1 : 0]?.focus();
  }, []);
  const { trigger: triggerRef, panel: panelRef } = useAnchoredMenu(open, 'bottom-end', focusFirstItem);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const closeOnOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); triggerRef.current?.focus(); setOpen(false); }
      if (event.key === 'Tab') { triggerRef.current?.focus(); setOpen(false); }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
      if (!items.length) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
      items[next].focus();
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, panelRef, triggerRef]);

  return (
    <div className="action-menu">
      {context && <span hidden id={menuId + '-context'}>{context}</span>}
      <button
        ref={triggerRef}
        type="button"
        className="action-menu__trigger"
        aria-label={label}
        aria-describedby={context ? menuId + '-context' : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onKeyDown={event => { if (!open && ['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); focusLast.current = event.key === 'ArrowUp'; setOpen(true); } }}
        onClick={() => { focusLast.current = false; setOpen((current) => !current); }}
      >
        <MoreVertical size={18} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            className="action-menu__panel"
            role="menu"
            id={menuId}
            aria-label={label}
            aria-describedby={context ? menuId + '-context' : undefined}
            data-modal-menu={triggerRef.current?.closest('.modal-overlay') ? 'true' : undefined}
            onClick={(event) => {
              if (!(event.target as Element).closest('[role="menuitem"]')) return;
              triggerRef.current?.focus();
              setOpen(false);
            }}
          >

            {children}
          </div>,
          document.body,
        )}
    </div>
  );
}
