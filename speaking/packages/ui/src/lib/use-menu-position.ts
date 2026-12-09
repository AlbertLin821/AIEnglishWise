import { useLayoutEffect, type RefObject } from 'react';

const edge = 8;
const gap = 4;

/** Places a fixed menu beside its trigger, within the visible viewport. */
export function useMenuPosition(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  menuRef: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!open || !trigger || !menu) return;

    const viewport = window.visualViewport;
    function update() {
      if (!trigger || !menu) return;
      const rect = trigger.getBoundingClientRect();
      const leftEdge = (viewport?.offsetLeft ?? 0) + edge;
      const topEdge = (viewport?.offsetTop ?? 0) + edge;
      const rightEdge = leftEdge + (viewport?.width ?? document.documentElement.clientWidth) - 2 * edge;
      const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight) - 2 * edge;
      const below = Math.max(0, bottomEdge - rect.bottom - gap);
      const above = Math.max(0, rect.top - topEdge - gap);
      const height = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
      const flip = height > below && above > below;
      menu.style.maxWidth = `${Math.max(0, rightEdge - leftEdge)}px`;
      menu.style.maxHeight = `${flip ? above : below}px`;
      menu.style.top = `${flip ? rect.top - gap - menu.offsetHeight : rect.bottom + gap}px`;
      menu.style.left = `${Math.max(leftEdge, Math.min(rect.right - menu.offsetWidth, rightEdge - menu.offsetWidth))}px`;
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(trigger);
    observer.observe(menu);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
    };
  }, [open, triggerRef, menuRef]);
}
