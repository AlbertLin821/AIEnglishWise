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
        className={cn('staff-menu-trigger', buttonClassName)}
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
 * A folder: a plain white card on the page, so a screen full of schools reads as separate things.
 * No tab and no icon, at the owner's request.
 */
export function FolderCard({ id, to, state, title, subtitle, meta, badge, menu = [] }: Props) {
  const more = useItemMenu(id, title, menu, 'roster-folder__more');
  return (
    <li data-folder={id} className={cn('roster-folder', menu.length > 0 && 'roster-folder--menu')} onContextMenu={more.onContextMenu}>
      {/* Every folder in a row is the same size: each line is one line, cut short with an ellipsis, and the
          link's title shows the whole name when the pointer rests on it. */}
      <Link to={to} state={state} title={title} className="roster-folder__link">
        <span className="roster-folder__title">{title}</span>
        {subtitle && <span className="roster-folder__line">{subtitle}</span>}
        {/* The shared status badge, for a state that needs attention. */}
        {badge && <span className="roster-folder__badge"><span data-badge className="staff-badge" data-tone="warn">{badge}</span></span>}
        {meta && <span className="roster-folder__meta">{meta}</span>}
      </Link>
      {more.button}
      {more.menu}
    </li>
  );
}
