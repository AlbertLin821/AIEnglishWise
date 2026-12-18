import { useCallback, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { MoreIcon, cn } from '@speakingwise/ui';

import { TreeMenu, type OpenMenu, type TreeMenuItem } from './TreeBox';

/**
 * One menu, opened two ways: the 「⋯」 button (touch and keyboard) and a right click on the
 * owner. `name` goes into the button's accessible name, so each button says what it acts on.
 */
export function useItemMenu(key: string, name: string, items: TreeMenuItem[], buttonClassName?: string) {
  const { t } = useTranslation();
  const [at, setAt] = useState<OpenMenu | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Focus goes back to the button before an item acts, so a dialog the item opens returns focus here when it closes.
  const rows = items.map((item) => ({ ...item, onSelect: () => { button.current?.focus(); item.onSelect(); } }));
  const close = useCallback((refocus: boolean) => {
    setAt(null);
    if (refocus) button.current?.focus();
  }, []);

  const onContextMenu = (event: MouseEvent<HTMLElement>) => {
    if (!items.length) return;
    event.preventDefault();
    // The menu key reports no pointer position; open under the element instead.
    const rect = event.currentTarget.getBoundingClientRect();
    const keyboard = event.clientX === 0 && event.clientY === 0;
    setAt({ key, items: rows, x: keyboard ? rect.left + 24 : event.clientX, y: keyboard ? rect.bottom : event.clientY });
  };

  return {
    onContextMenu,
    button: items.length > 0 && (
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        aria-label={t('roster.folder.more', { name })}
        className={cn(
          'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-soft hover:bg-brand-light hover:text-brand focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
          buttonClassName,
        )}
        onClick={(event) => {
          // The menu leaves presses on this button alone (`owner` below), so the button is what closes it.
          if (at) {
            setAt(null);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setAt({ key, items: rows, x: rect.left, y: rect.bottom + 4 });
        }}
      >
        <MoreIcon />
      </button>
    ),
    menu: at && <TreeMenu at={at} label={t('roster.menu.label')} onClose={close} owner={button} />,
  };
}

interface Props {
  /** Value of `data-folder`, such as "school:s1" or "class:c1". */
  id: string;
  /** Where the folder opens. A link, so Enter, a middle click and the back button all work. */
  to: string;
  /** Kept in the history entry the link opens. */
  state?: unknown;
  title: string;
  /** First line under the title, such as the school code or the teachers. */
  subtitle?: ReactNode;
  /** Last line, such as 「12 班，380 人」. */
  meta?: string;
  /** A state worth noticing, such as 「尚未指派老師」. */
  badge?: string;
  menu?: TreeMenuItem[];
}

/**
 * A folder: a plain card with a border a little stronger than the page's other lines, so a
 * screen full of schools reads as separate things. No tab and no icon, at the owner's request.
 */
export function FolderCard({ id, to, state, title, subtitle, meta, badge, menu = [] }: Props) {
  const more = useItemMenu(id, title, menu, 'absolute end-1 top-1');
  return (
    <li data-folder={id} className="relative list-none" onContextMenu={more.onContextMenu}>
      <Link
        to={to}
        state={state}
        title={title}
        className={cn(
          'flex h-28 flex-col gap-1 rounded-md border border-line-strong/60 bg-white p-3 text-ink no-underline',
          'hover:border-brand hover:bg-brand-lighter focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        )}
      >
        {/* Every folder is the same size: each line is one line, cut short with an ellipsis, and the link's
            title shows the whole name when the pointer rests on it. Only the name makes room for the menu button. */}
        <span className={cn('block min-h-8 truncate text-base leading-8 font-semibold', menu.length > 0 && 'pe-9')}>{title}</span>
        {subtitle && <span className="truncate text-sm leading-7 text-ink-soft">{subtitle}</span>}
        {/* The site's own status badge (aienglishwise-theme.css), the same one Writing uses for states that need attention. */}
        {badge && <span className="flex h-7 min-w-0 items-center"><span data-badge className="badge badge-warning max-w-full truncate font-semibold">{badge}</span></span>}
        {meta && <span className="mt-auto pt-1 text-sm text-ink-soft tabular-nums">{meta}</span>}
      </Link>
      {more.button}
      {more.menu}
    </li>
  );
}
