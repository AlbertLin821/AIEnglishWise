import type { ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { Card } from '@astryxdesign/core/Card';

export type PanelHeaderVariant = 'tab' | 'band';

export interface PanelProps {
  /** 區塊標題，例如「考試區」「練習區」。 */
  title?: ReactNode;
  /** tab 為品牌色頁籤，band 為白底標題列。 */
  headerVariant?: PanelHeaderVariant;
  /** 標題列右側內容，例如題號或剩餘時間。 */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function Panel({
  title,
  headerVariant = 'tab',
  aside,
  children,
  className,
  bodyClassName,
}: PanelProps) {
  const hasHeader = title !== undefined || aside !== undefined;

  return (
    <Card
      padding={0}
      width="100%"
      className={cn(
        'sw-astryx-panel flex min-w-0 max-w-full flex-col overflow-hidden',
        className,
      )}
    >
      {hasHeader && (
        <header
          className={cn(
            'flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4',
            headerVariant === 'band' && 'surface-panel-head',
          )}
        >
          {title !== undefined &&
            (headerVariant === 'tab' ? (
              <span className="sw-panel__tab -mb-px inline-flex min-h-12 min-w-0 max-w-full items-center break-words py-2 rounded-t-md bg-brand px-4 text-base font-semibold text-white">
                {title}
              </span>
            ) : (
              <h2 className="text-lg font-semibold text-ink">{title}</h2>
            ))}
          {aside && <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-3">{aside}</div>}
        </header>
      )}
      <div className={cn('min-w-0 flex-1 p-5', bodyClassName)}>{children}</div>
    </Card>
  );
}
