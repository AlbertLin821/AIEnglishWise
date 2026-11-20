import { cn } from '../lib/cn.js';
import { MicIcon } from './icons.js';

export type RecordButtonVariant = 'circle' | 'pill';
export type RecordState = 'idle' | 'recording' | 'recorded';

export interface RecordButtonProps {
  state: RecordState;
  variant?: RecordButtonVariant;
  label?: string;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

/**
 * 錄音鈕。
 * circle 是稿面上考試區的大圓形按鈕，pill 是練習區的「錄音」按鈕。
 */
export function RecordButton({
  state,
  variant = 'circle',
  label,
  onClick,
  disabled = false,
  className,
}: RecordButtonProps) {
  const recording = state === 'recording';

  if (variant === 'pill') {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={recording}
        className={cn(
          'inline-flex h-11 items-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
          recording
            ? 'border-record bg-white text-record'
            : 'border-brand bg-brand text-white hover:bg-brand-hover',
          disabled && 'pointer-events-none opacity-45',
          className,
        )}
      >
        <span
          className={cn(
            'inline-block h-2.5 w-2.5 rounded-full',
            recording ? 'bg-record' : 'bg-white',
          )}
          aria-hidden="true"
        />
        {label ?? (recording ? '錄音中' : '錄音')}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={recording}
      aria-label={recording ? '停止錄音' : '開始錄音'}
      className={cn(
        'inline-flex items-center justify-center rounded-full transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand',
        recording
          ? 'h-16 w-16 bg-brand text-white ring-4 ring-record/30'
          : 'h-16 w-16 bg-brand text-white hover:bg-brand-hover',
        disabled && 'pointer-events-none opacity-45',
        className,
      )}
    >
      <MicIcon size={26} />
    </button>
  );
}
