import { autoUpdate, computePosition, detectOverflow, offset, shift, size } from '@floating-ui/dom';
import { useLayoutEffect, useRef } from 'react';

export function useAnchoredMenu(
  open: boolean,
  placement: 'bottom-start' | 'bottom-end',
  onReady: (panel: HTMLDivElement) => void,
) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const anchor = trigger.current;
    const menu = panel.current;
    if (!open || !anchor || !menu) return;

    let revision = 0;
    let ready = false;
    const stop = autoUpdate(anchor, menu, async () => {
      const current = ++revision;
      const position = await computePosition(anchor, menu, {
        placement,
        strategy: 'fixed',
        middleware: [
          offset(4),
          {
            name: 'fitVertical',
            async fn(state) {
              const overflow = await detectOverflow(state, { elementContext: 'reference', boundary: [], padding: 8 });
              const below = -overflow.bottom - 4;
              const above = -overflow.top - 4;
              // Measure the full content even when a previous calculation limited the panel height.
              const content = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
              const next = below < content && above > below
                ? (placement === 'bottom-start' ? 'top-start' : 'top-end')
                : placement;
              return next === state.placement ? {} : { reset: { placement: next } };
            },
          },
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply({ availableWidth, availableHeight, rects }) {
              if (current !== revision) return;
              menu.style.maxWidth = Math.max(0, availableWidth) + 'px';
              menu.style.maxHeight = Math.max(0, availableHeight) + 'px';
              menu.style.setProperty('--trigger-width', rects.reference.width + 'px');
            },
          }),
        ],
      });
      if (current !== revision) return;
      menu.style.left = position.x + 'px';
      menu.style.top = position.y + 'px';
      menu.style.visibility = 'visible';
      if (!ready) {
        ready = true;
        onReady(menu);
      }
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && menu.contains(focused)) {
        const item = focused.getBoundingClientRect();
        const bounds = menu.getBoundingClientRect();
        if (item.bottom > bounds.bottom) menu.scrollTop += item.bottom - bounds.bottom;
        else if (item.top < bounds.top) menu.scrollTop -= bounds.top - item.top;
      }
    });
    return () => {
      revision++;
      stop();
    };
  }, [open, placement, onReady]);

  return { trigger, panel };
}
