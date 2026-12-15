import React, { useLayoutEffect, useRef } from 'react';

type ResizableTableContainerProps = {
  children: React.ReactNode;
  className?: string;
  storageKey?: string;
  autoFit?: boolean;
  /**
   * When provided, the column-resize setup only re-runs when this value changes
   * instead of on every `children` change. This is required for virtualized
   * tables whose body rows change on every scroll frame; otherwise the resize
   * effect would re-run continuously and thrash performance.
   */
  columnsSignature?: string | number;
  /** Receives the scroll container element (used as the virtualizer scroll root). */
  scrollRef?: React.RefObject<HTMLDivElement | null>;
};

const MIN_COLUMN_WIDTH = 96;

const ResizableTableContainer: React.FC<ResizableTableContainerProps> = ({
  children,
  className = '',
  storageKey,
  autoFit = false,
  columnsSignature,
  scrollRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // When a stable column signature is supplied, avoid depending on `children`
  // so scroll-driven row changes don't retrigger the measurement effect.
  const resizeDep = columnsSignature ?? children;

  useLayoutEffect(() => {
    const container = containerRef.current;
    const table = container?.querySelector('table');
    const headerRow = table?.querySelector('thead tr');
    if (!container || !table || !headerRow) return;

    table.classList.add('table--resizable');
    table.classList.toggle('table--auto-fit', autoFit);

    const headers = Array.from(headerRow.querySelectorAll('th')) as HTMLTableCellElement[];
    if (headers.length === 0) return;

    let colgroup = table.querySelector('colgroup[data-resizable="true"]') as HTMLTableColElement | null;
    if (!colgroup) {
      colgroup = document.createElement('colgroup') as unknown as HTMLTableColElement;
      colgroup.setAttribute('data-resizable', 'true');
      table.insertBefore(colgroup, table.firstChild);
    }

    while (colgroup.children.length < headers.length) {
      colgroup.appendChild(document.createElement('col'));
    }
    while (colgroup.children.length > headers.length) {
      colgroup.removeChild(colgroup.lastChild as ChildNode);
    }

    const cols = Array.from(colgroup.children) as HTMLTableColElement[];
    const savedWidths = storageKey
      ? (() => {
          try {
            const raw = window.localStorage.getItem(`table-widths:${storageKey}`);
            const parsed = raw ? JSON.parse(raw) : null;
            return Array.isArray(parsed) ? parsed : null;
          } catch {
            return null;
          }
        })()
      : null;

    headers.forEach((header, index) => {
      header.classList.add('table-resizable__th');
      const width =
        typeof savedWidths?.[index] === 'number' && Number.isFinite(savedWidths[index]) && savedWidths[index] >= MIN_COLUMN_WIDTH
          ? savedWidths[index]
          : autoFit ? undefined : Math.max(MIN_COLUMN_WIDTH, Math.ceil(header.getBoundingClientRect().width));
      const cssWidth = width === undefined ? '' : `${width}px`;
      cols[index].style.width = cssWidth;
      header.style.width = cssWidth;

      let handle = header.querySelector('.table-resizable__handle') as HTMLSpanElement | null;
      if (!handle) {
        handle = document.createElement('span');
        handle.className = 'table-resizable__handle';
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-orientation', 'vertical');
        header.appendChild(handle);
      }
      handle.tabIndex = 0;
      handle.setAttribute('aria-label', `${header.textContent?.trim() || `Column ${index + 1}`} — 欄寬 / column width`);
      handle.setAttribute('aria-valuemin', String(MIN_COLUMN_WIDTH));
      const measured = Math.round(width ?? header.getBoundingClientRect().width);
      handle.setAttribute('aria-valuenow', String(measured));
      handle.setAttribute('aria-valuetext', `${measured} px`);
      handle.title = '← → 調整欄寬 / Resize column';
    });

    const persistWidths = () => {
      if (!storageKey) return;
      try {
        const widths = cols.map((col) => {
          const raw = Number.parseFloat(col.style.width);
          return Number.isFinite(raw) ? raw : null;
        });
        window.localStorage.setItem(`table-widths:${storageKey}`, JSON.stringify(widths));
      } catch {
        /* ignore storage errors */
      }
    };

    let activeIndex = -1;
    let startX = 0;
    let startWidth = 0;

    const setColumnWidth = (index: number, width: number) => {
      const nextWidth = Math.max(MIN_COLUMN_WIDTH, Math.round(width));
      cols[index].style.width = `${nextWidth}px`;
      headers[index].style.width = `${nextWidth}px`;
      const handle = headers[index].querySelector('.table-resizable__handle');
      handle?.setAttribute('aria-valuenow', String(nextWidth));
      handle?.setAttribute('aria-valuetext', `${nextWidth} px`);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (activeIndex < 0) return;
      setColumnWidth(activeIndex, startWidth + event.clientX - startX);
    };

    const stopResize = () => {
      if (activeIndex < 0) return;
      activeIndex = -1;
      document.body.classList.remove('table-resizing');
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stopResize);
      window.removeEventListener('pointercancel', stopResize);
      persistWidths();
    };

    const cleanupListeners: Array<() => void> = [];

    headers.forEach((header, index) => {
      const handle = header.querySelector('.table-resizable__handle') as HTMLSpanElement | null;
      if (!handle) return;

      const onPointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        handle.focus({ preventScroll: true });
        activeIndex = index;
        startX = event.clientX;
        startWidth = cols[index].getBoundingClientRect().width || header.getBoundingClientRect().width;
        document.body.classList.add('table-resizing');
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', stopResize);
        window.addEventListener('pointercancel', stopResize);
      };

      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        event.stopPropagation();
        const width = Number.parseFloat(cols[index].style.width) || header.getBoundingClientRect().width;
        const delta = (event.shiftKey ? 64 : 16) * (event.key === 'ArrowRight' ? 1 : -1);
        setColumnWidth(index, width + delta);
        persistWidths();
      };

      handle.addEventListener('pointerdown', onPointerDown);
      handle.addEventListener('keydown', onKeyDown);
      cleanupListeners.push(() => handle.removeEventListener('pointerdown', onPointerDown));
      cleanupListeners.push(() => handle.removeEventListener('keydown', onKeyDown));
    });

    return () => {
      stopResize();
      cleanupListeners.forEach((fn) => fn());
    };
  }, [resizeDep, storageKey, autoFit]);

  return (
    <div
      ref={(el) => {
        containerRef.current = el;
        if (scrollRef) scrollRef.current = el;
      }}
      className={`table-container ${className}`.trim()}
    >
      {children}
    </div>
  );
};

export default ResizableTableContainer;
