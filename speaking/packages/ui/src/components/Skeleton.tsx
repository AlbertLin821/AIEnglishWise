import type { CSSProperties } from 'react';

import { cn } from '../lib/cn.js';

export interface SkeletonProps {
  className?: string;
  style?: CSSProperties;
}

/** 骨架畫面。用來取代整頁 spinner，資料載入時版面不會閃爍。 */
export function Skeleton({ className, style }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      style={style}
      className={cn('sw-skeleton motion-safe:animate-pulse rounded-md bg-line/60', className)}
    />
  );
}

/** 一列骨架，模仿面板標題列與內容的高度。 */
export function SkeletonPanel({
  rows = 3,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <Skeleton className="h-6 w-40" />
      <div className="flex flex-col gap-3 rounded-lg border border-line p-5">
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton key={index} className="h-4" style={{ width: `${90 - index * 15}%` }} />
        ))}
      </div>
    </div>
  );
}
