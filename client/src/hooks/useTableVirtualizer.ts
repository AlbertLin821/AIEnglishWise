import { useVirtualizer } from '@tanstack/react-virtual';
import type { RefObject } from 'react';

export type TableVirtualizer = {
  /** Whether virtualization is active (row count exceeded the threshold). */
  enabled: boolean;
  scrollToIndex: (index:number)=>void;
  /** Visible virtual rows (empty when disabled). */
  items: ReturnType<ReturnType<typeof useVirtualizer>['getVirtualItems']>;
  /** Spacer height (px) rendered above the visible rows. */
  paddingTop: number;
  /** Spacer height (px) rendered below the visible rows. */
  paddingBottom: number;
  /** Ref callback to attach to each rendered row for dynamic height measurement. */
  measureElement: (node: Element | null) => void;
};

type Options = {
  /** Total number of rows in the dataset. */
  count: number;
  /** Scroll container element ref (the table container). */
  scrollRef: RefObject<HTMLElement | null>;
  /** Only virtualize once the dataset grows beyond this size. */
  threshold?: number;
  /** Estimated row height (px); dynamic measurement corrects this per row. */
  estimateSize?: number;
  /** Extra rows rendered outside the viewport to reduce blank flashes. */
  overscan?: number;
};

/**
 * Windowing helper for large `<table>` bodies. Uses the "spacer rows" technique
 * so native table semantics and column widths (colgroup) are preserved, while
 * dynamic per-row measurement keeps variable-height rows aligned.
 */
export function useTableVirtualizer({
  count,
  scrollRef,
  threshold = 50,
  estimateSize = 52,
  overscan = 10,
}: Options): TableVirtualizer {
  const enabled = count > threshold;

  const virtualizer = useVirtualizer({
    count: enabled ? count : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimateSize,
    overscan,
  });

  const items = enabled ? virtualizer.getVirtualItems() : [];
  const totalSize = enabled ? virtualizer.getTotalSize() : 0;
  const paddingTop = items.length > 0 ? items[0].start : 0;
  const paddingBottom = items.length > 0 ? totalSize - items[items.length - 1].end : 0;

  return {
    enabled,
    scrollToIndex: index=>virtualizer.scrollToIndex(index,{align:"center"}),
    items,
    paddingTop,
    paddingBottom,
    measureElement: virtualizer.measureElement,
  };
}
