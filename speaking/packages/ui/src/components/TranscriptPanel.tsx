import { useState, type ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { ChevronDownIcon, DocumentIcon } from './icons.js';

export interface TranscriptPanelProps {
  title: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}

/** 錄音逐字稿面板，可摺疊。稿面上是「文件圖示 + 標題 + 收合箭頭」。 */
export function TranscriptPanel({
  title,
  children,
  defaultOpen = true,
  className,
}: TranscriptPanelProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={cn('rounded-lg border border-line bg-white', className)}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium text-ink hover:bg-slate-050 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand"
      >
        <DocumentIcon size={18} className="text-ink-soft" />
        {title}
        <ChevronDownIcon
          size={18}
          className={cn('ml-auto text-ink-soft transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && <div className="border-t border-line px-4 py-4">{children}</div>}
    </section>
  );
}
