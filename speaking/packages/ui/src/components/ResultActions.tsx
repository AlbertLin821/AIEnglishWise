import { useId, useRef, type ReactNode } from 'react';

/**
 * The "⋯" menu of a list row. Children are the items: `<button type="button" role="menuitem">`;
 * add the class `text-danger` to a destructive one and keep it last.
 */
export function ResultActions({ id, label, children }: {
  id?: string;
  label: string;
  children: ReactNode;
}) {
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="result-options">
      <button ref={trigger} type="button" id={id} aria-label={label} aria-haspopup="menu" popoverTarget={panelId}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <circle cx="4" cy="10" r="1.6" />
          <circle cx="10" cy="10" r="1.6" />
          <circle cx="16" cy="10" r="1.6" />
        </svg>
      </button>
      <div id={panelId} popover="auto" role="menu" aria-label={label} onClick={(event) => {
        if (!(event.target as Element).closest('button')) return;
        event.currentTarget.hidePopover();
        trigger.current?.focus();
      }}>
        {children}
      </div>
    </div>
  );
}
