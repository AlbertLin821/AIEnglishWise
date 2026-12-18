import { useState, type ReactNode } from 'react';

import { cn } from '../lib/cn.js';

export interface ModeSplitProps {
  examLabel: string;
  practiceLabel: string;
  exam: ReactNode;
  practice: ReactNode;
  className?: string;
  singlePanel?: boolean;
  modeLabel?: string;
  disabled?: boolean;
  beforePanel?: ReactNode;
}

/**
 * 考試區 / 練習區雙欄。
 * 桌機並排兩欄各自捲動，平板與手機改用分段控制切換單欄。
 */
export function ModeSplit({ examLabel, practiceLabel, exam, practice, className, singlePanel = false, modeLabel = '作答模式', disabled = false, beforePanel }: ModeSplitProps) {
  const [side, setSide] = useState<'exam' | 'practice'>(singlePanel ? 'practice' : 'exam');

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      <div
        role="group"
        aria-label={modeLabel}
        className={cn('aew-modeswitch flex gap-1 rounded-md border border-line bg-slate-050 p-1', !singlePanel && 'lg:hidden')}
      >
        {[
          { key: 'exam' as const, label: examLabel },
          { key: 'practice' as const, label: practiceLabel },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={side === item.key}
            disabled={disabled}
            onClick={() => setSide(item.key)}
            className={cn(
              'min-h-11 min-w-0 flex-1 rounded px-2 text-sm font-medium transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
              side === item.key ? 'bg-brand text-white' : 'text-ink-soft hover:text-ink',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {beforePanel}
      <div className={cn('grid grid-cols-1 gap-5', !singlePanel && 'lg:grid-cols-2')}>
        <div hidden={singlePanel && side !== 'exam'} className={cn('flex-col', side === 'exam' ? 'flex' : !singlePanel && 'hidden lg:flex')}>{exam}</div>
        <div hidden={singlePanel && side !== 'practice'} className={cn('flex-col', side === 'practice' ? 'flex' : !singlePanel && 'hidden lg:flex')}>
          {practice}
        </div>
      </div>
    </div>
  );
}
