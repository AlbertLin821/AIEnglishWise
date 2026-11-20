import type { ReactNode } from 'react';

import { formatDuration } from '@speakingwise/shared';

import { cn } from '../lib/cn.js';
import { ClockIcon } from './icons.js';

export interface TimerChipProps {
  /** 計時器名稱，例如「準備時間」「作答時間」。 */
  label: string;
  /** 剩餘秒數。 */
  seconds?: number;
  /** 已過秒數，用於顯示「00:00 / 00:15」這種形式。 */
  elapsed?: number;
  total?: number;
  icon?: ReactNode;
  className?: string;
}

/**
 * 計時器標籤。稿面上是「時鐘圖示 + 名稱 + teal 色秒數」。
 */
export function TimerChip({ label, seconds, elapsed, total, icon, className }: TimerChipProps) {
  const value =
    elapsed !== undefined && total !== undefined
      ? `${formatDuration(elapsed)} / ${formatDuration(total)}`
      : formatDuration(seconds ?? 0);

  return (
    <span className={cn('inline-flex items-center gap-2 text-sm text-ink', className)}>
      {icon ?? <ClockIcon size={16} className="text-ink-soft" />}
      <span>{label}</span>
      <span className="tabular font-semibold text-brand">{value}</span>
    </span>
  );
}

/** 大型計時顯示，用於考試區中央。 */
export function TimerDisplay({
  elapsed,
  total,
  className,
}: {
  elapsed: number;
  total: number;
  className?: string;
}) {
  return (
    <span
      className={cn('tabular text-2xl font-semibold text-ink', className)}
      role="timer"
      aria-live="off"
    >
      {formatDuration(elapsed)} <span className="text-ink-light">/</span> {formatDuration(total)}
    </span>
  );
}
