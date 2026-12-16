import { useId, useRef, type ReactNode } from 'react';

export function ResultActions({ id, label, children }: {
  id?: string;
  label: string;
  children: ReactNode;
}) {
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="result-options">
      <button ref={trigger} type="button" id={id} aria-label={label} popoverTarget={panelId}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <circle cx="10" cy="4" r="1.8" />
          <circle cx="10" cy="10" r="1.8" />
          <circle cx="10" cy="16" r="1.8" />
        </svg>
      </button>
      <div id={panelId} popover="auto" onClick={(event) => {
        if (!(event.target as Element).closest('button')) return;
        event.currentTarget.hidePopover();
        trigger.current?.focus();
      }}>
        {children}
      </div>
    </div>
  );
}
