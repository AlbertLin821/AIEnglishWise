import { useLayoutEffect } from 'react';

export function useDrawerAlignment(open: boolean, trigger: string, drawer: string) {
  useLayoutEffect(() => {
    if (!open) return;
    const button = document.querySelector<HTMLElement>(trigger);
    const panel = document.querySelector<HTMLElement>(drawer);
    if (!button || !panel) return;
    const align = () => {
      const box = button.getBoundingClientRect();
      panel.style.setProperty('--toggle-x', box.left + 'px');
      panel.style.setProperty('--toggle-y', Math.max(0, box.top) + 'px');
      panel.style.setProperty('--toggle-size', box.width + 'px');
    };
    panel.scrollTop = 0;
    align();
    const observer = new ResizeObserver(align);
    observer.observe(button.closest('header') ?? button);
    window.addEventListener('resize', align);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', align);
    };
  }, [open, trigger, drawer]);
}
