import { useId, type ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { ChartIcon, LightbulbIcon, SparkleIcon } from './icons.js';

export interface HintStackProps {
  /** 提示層級標籤，例如「提示 1」。 */
  hintLabels: string[];
  /** 目前展開的提示層級索引，-1 表示沒有。 */
  activeHint: number;
  onSelectHint: (index: number) => void;
  /** AI 建議是否解鎖（完成錄音後）。 */
  adviceEnabled?: boolean;
  /** AI 評分是否解鎖（完成錄音後）。 */
  scoreEnabled?: boolean;
  onAdvice?: () => void;
  onScore?: () => void;
  adviceLabel?: string;
  scoreLabel?: string;
  className?: string;
}

/**
 * 提示與 AI 按鈕列。稿面上是「提示 1 / 2 / 3 | AI 建議 | AI 評分」，
 * AI 按鈕在完成錄音前是停用狀態。
 */
export function HintStack({
  hintLabels,
  activeHint,
  onSelectHint,
  adviceEnabled = false,
  scoreEnabled = false,
  onAdvice,
  onScore,
  adviceLabel = 'AI 建議',
  scoreLabel = 'AI 評分',
  className,
}: HintStackProps) {
  const aiButton =
    'inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {hintLabels.map((label, index) => (
        <button
          key={label}
          type="button"
          onClick={() => onSelectHint(index)}
          aria-pressed={activeHint === index}
          className={cn(
            'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-2 text-sm font-medium transition-colors sm:px-3',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
            activeHint === index
              ? 'border-brand bg-brand-light text-brand'
              : 'border-line bg-white text-ink hover:border-brand hover:text-brand',
          )}
        >
          <LightbulbIcon size={16} />
          {label}
        </button>
      ))}

      {(onAdvice || onScore) && <span aria-hidden="true" className="mx-1 h-6 w-px bg-line" />}

      {onAdvice && <button
        type="button"
        onClick={onAdvice}
        disabled={!adviceEnabled}
        className={cn(
          aiButton,
          adviceEnabled
            ? 'border-line bg-white text-ink hover:border-brand hover:text-brand'
            : 'border-line bg-slate-050 text-ink-light',
        )}
      >
        <SparkleIcon size={16} />
        {adviceLabel}
      </button>}

      {onScore && <button
        type="button"
        onClick={onScore}
        disabled={!scoreEnabled}
        className={cn(
          aiButton,
          scoreEnabled
            ? 'border-line bg-white text-ink hover:border-brand hover:text-brand'
            : 'border-line bg-slate-050 text-ink-light',
        )}
      >
        <ChartIcon size={16} />
        {scoreLabel}
      </button>}
    </div>
  );
}

export interface SupportPanelProps {
  title: ReactNode;
  tabs: Array<{ key: string; label: string }>;
  activeTab: string;
  onTabChange: (key: string) => void;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * 學習輔助面板。稿面上是「標題 + 分頁（提示內容 / AI 建議 / AI 評分）+ 內容 + 註記」。
 */
export function SupportPanel({
  title,
  tabs,
  activeTab,
  onTabChange,
  children,
  footer,
  className,
}: SupportPanelProps) {
  const panelId = useId();
  return (
    <section className={cn('rounded-lg border border-line bg-white', className)}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h3 className="text-base font-semibold text-ink">{title}</h3>

        <div role="tablist" aria-label={typeof title === 'string' ? title : undefined} className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`${panelId}-tab-${tab.key}`}
              aria-controls={`${panelId}-content-${tab.key}`}
              tabIndex={activeTab === tab.key ? 0 : -1}
              aria-selected={activeTab === tab.key}
              onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const index = tabs.findIndex(item => item.key === tab.key);
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
                const nextTab = tabs[next];
                if (!nextTab) return;
                onTabChange(nextTab.key);
                document.getElementById(`${panelId}-tab-${nextTab.key}`)?.focus();
              }}
              onClick={() => onTabChange(tab.key)}
              className={cn(
                'min-h-11 rounded px-2 py-1.5 text-sm font-medium transition-colors sm:px-3',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                activeTab === tab.key
                  ? 'border-b-2 border-brand text-brand'
                  : 'border-b-2 border-transparent text-ink-soft hover:text-ink',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <div role="tabpanel" id={`${panelId}-content-${activeTab}`} aria-labelledby={`${panelId}-tab-${activeTab}`} tabIndex={0} className="px-4 py-4">{children}</div>

      {footer && (
        <footer className="border-t border-line px-4 py-3 text-xs text-ink-soft">{footer}</footer>
      )}
    </section>
  );
}
