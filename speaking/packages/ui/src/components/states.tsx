import type { ReactNode } from 'react';

import { DelayedStatus } from './PlatformNavigation.js';
import { Button } from './Button.js';

/*
 * The sw-* class names are hooks for staff-patterns.css: inside the staff workspace these states get
 * the staff look (left aligned, 1px line, 12px corners). On student pages only the Tailwind classes apply.
 */

export function LoadingState({ label }: { label: string }) {
  return (
    <DelayedStatus><div role="status" className="sw-loading flex items-center justify-center gap-3 py-12 text-ink-soft">
      <span className="sw-spinner h-4 w-4 animate-spin rounded-full border-2 border-line border-t-brand" />
      <span className="text-sm">{label}</span>
    </div></DelayedStatus>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="sw-empty flex flex-col items-center gap-3 rounded-lg border border-dashed border-line px-6 py-12 text-center">
      <p className="sw-empty__title text-base font-medium text-ink">{title}</p>
      {description && <p className="sw-empty__text max-w-md text-sm text-ink-soft">{description}</p>}
      {action}
    </div>
  );
}

export interface ErrorStateProps {
  title: string;
  description?: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorState({ title, description, retryLabel, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="sw-error flex flex-col items-center gap-3 rounded-lg border border-danger/40 bg-danger-light px-6 py-10 text-center"
    >
      <p className="sw-error__title text-base font-medium text-ink">{title}</p>
      {description && <p className="sw-error__text max-w-md text-sm text-ink-soft">{description}</p>}
      {onRetry && retryLabel && (
        <Button variant="outline" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
