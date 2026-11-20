import { cn } from '../lib/cn.js';

export type QuestionState = 'answered' | 'current' | 'pending';

export interface QuestionChip {
  /** 顯示文字，例如 "Q5" 或 "3"。 */
  label: string;
  state: QuestionState;
}

export interface QuestionChipsProps {
  /** 左側標籤，例如「題次」「第 3 句 / 共 7 句」。 */
  caption?: string;
  items: QuestionChip[];
  className?: string;
}

/**
 * 題次進度。稿面上有兩種：字母標籤（Q5/Q6/Q7）與數字圓點（1 到 7）。
 */
export function QuestionChips({ caption, items, className }: QuestionChipsProps) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      {caption && <span className="text-sm text-ink-soft">{caption}</span>}

      <ul className="flex flex-wrap items-center gap-2">
        {items.map((item) => (
          <li key={item.label}>
            <span
              aria-current={item.state === 'current' ? 'true' : undefined}
              className={cn(
                'inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-sm font-medium transition-colors',
                item.state === 'current' && 'border-brand bg-brand text-white',
                item.state === 'answered' && 'border-brand/40 bg-brand-light text-brand',
                item.state === 'pending' && 'border-line bg-white text-ink-soft',
              )}
            >
              {item.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
