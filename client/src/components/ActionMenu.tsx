import { MoreVertical } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useId } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';

type ActionMenuProps = {
  children: ReactNode;
  label?: string;
};

export default function ActionMenu({ children, label }: ActionMenuProps) {
  const { locale } = useTeacherLocale();
  label ??= locale === 'en' ? 'Actions' : '操作';
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const panel = panelRef.current;
    const panelWidth = panel?.offsetWidth ?? 160;
    const panelHeight = panel?.offsetHeight ?? 0;
    const margin = 8;

    // Right-align the panel to the trigger, keeping it within the viewport.
    let left = rect.right - panelWidth;
    left = Math.max(margin, Math.min(left, window.innerWidth - panelWidth - margin));

    // Prefer below the trigger; flip above when there isn't enough room.
    let top = rect.bottom + 4;
    if (panelHeight && top + panelHeight > window.innerHeight - margin) {
      const above = rect.top - 4 - panelHeight;
      if (above >= margin) top = above;
    }

    setPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const reposition = () => updatePosition();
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
    panelRef.current?.querySelectorAll<HTMLElement>('button, a[href]').forEach(item => { item.setAttribute('role', 'menuitem'); item.tabIndex = -1; });
    panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();

    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (open && pos && !panelRef.current?.contains(document.activeElement)) panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [open, pos]);

  return (
    <div className="action-menu">
      <button
        ref={triggerRef}
        type="button"
        className="action-menu__trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onKeyDown={event => { if (!open && ['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); setOpen(true); } }}
        onClick={() => setOpen((current) => !current)}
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
            data-modal-menu={triggerRef.current?.closest('.modal-overlay') ? 'true' : undefined}
            style={{
              top: pos?.top ?? -9999,
              left: pos?.left ?? -9999,
              visibility: pos ? 'visible' : 'hidden',
            }}
            onClick={() => { triggerRef.current?.focus(); setOpen(false); }}
          >
            {children}
          </div>,
          document.body,
        )}
    </div>
  );
}
