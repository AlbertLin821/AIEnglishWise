import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { ChevronDownIcon, cn } from '@speakingwise/ui';

export interface TreeNode {
  /** Unique across the tree, also used as the `data-node` marker. */
  key: string;
  label: ReactNode;
  /** Small text after the label, such as a count. */
  meta?: ReactNode;
  children?: TreeNode[];
  /** Nodes that are not selectable only expand and collapse. */
  selectable: boolean;
}

/** Optional mouse drag and drop between nodes. */
export interface TreeDrag {
  canDrag: (node: TreeNode) => boolean;
  canDrop: (sourceKey: string, target: TreeNode) => boolean;
  onDrop: (sourceKey: string, target: TreeNode) => void;
}

/** One row of a node's context menu. */
export interface TreeMenuItem {
  key: string;
  label: string;
  /** Destructive actions are shown in the danger colour. */
  danger?: boolean;
  onSelect: () => void;
}

interface Props {
  label: string;
  nodes: TreeNode[];
  selectedKey: string | null;
  onSelect: (node: TreeNode) => void;
  drag?: TreeDrag;
  /** Context menu for a node (right click, the menu key or Shift+F10). No items means no menu. */
  menu?: (node: TreeNode) => TreeMenuItem[];
  /** Accessible name of the open menu. */
  menuLabel?: string;
}

export interface OpenMenu {
  key: string;
  x: number;
  y: number;
  items: TreeMenuItem[];
}

/** The context menu itself: fixed at the pointer, kept inside the viewport, closed by Escape or an outside press. */
export function TreeMenu({ at, label, onClose, owner }: {
  at: OpenMenu;
  label?: string;
  onClose: (refocus: boolean) => void;
  /** The button that opens this menu. A press on it is the button's to handle, so it can close the menu it opened. */
  owner?: { readonly current: HTMLElement | null };
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.left = `${Math.max(8, Math.min(at.x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(at.y, window.innerHeight - el.offsetHeight - 8))}px`;
    el.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [at]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || owner?.current?.contains(target)) return;
      onClose(false);
    };
    const away = () => onClose(false);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', away);
    };
  }, [onClose, owner]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape' || event.key === 'Tab') onClose(true);
    else if (event.key === 'ArrowDown') items[(index + 1) % items.length]?.focus();
    else if (event.key === 'ArrowUp') items[(index - 1 + items.length) % items.length]?.focus();
    else if (event.key === 'Home') items[0]?.focus();
    else if (event.key === 'End') items[items.length - 1]?.focus();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => {
        // The menu sits inside the thing it belongs to; a right click on the menu is not a new request to open it.
        event.preventDefault();
        event.stopPropagation();
      }}
      className="fixed z-50 min-w-44 rounded-md border border-line bg-white py-1 shadow-md"
      style={{ left: at.x, top: at.y }}
    >
      {at.items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          className={cn(
            'flex min-h-11 w-full items-center px-3 text-start text-sm hover:bg-slate-050 focus-visible:bg-slate-050 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
            item.danger ? 'text-danger' : 'text-ink',
          )}
          onClick={() => {
            onClose(false);
            item.onSelect();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function visible(nodes: TreeNode[], collapsed: Set<string>, parent: string | null, level: number, out: { node: TreeNode; parent: string | null; level: number }[]) {
  for (const node of nodes) {
    out.push({ node, parent, level });
    if (node.children?.length && !collapsed.has(node.key)) visible(node.children, collapsed, node.key, level + 1, out);
  }
  return out;
}

/** WAI-ARIA tree: arrow keys move, right and left expand and collapse, Enter selects. */
export function TreeBox({ label, nodes, selectedKey, onSelect, drag, menu, menuLabel }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [menuAt, setMenuAt] = useState<OpenMenu | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const endDrag = () => {
    setDragKey(null);
    setOverKey(null);
  };
  const root = useRef<HTMLUListElement>(null);
  const flat = visible(nodes, collapsed, null, 1, []);
  const tabKey = flat.some((f) => f.node.key === focusKey) ? focusKey : flat.some((f) => f.node.key === selectedKey) ? selectedKey : flat[0]?.node.key;

  const toggle = (key: string, open: boolean) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (open) next.delete(key);
      else next.add(key);
      return next;
    });
  const move = (key: string | undefined) => {
    if (!key) return;
    setFocusKey(key);
    const el = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-node]') ?? []).find((e) => e.dataset.node === key);
    el?.focus();
  };
  const activate = (node: TreeNode) => {
    setFocusKey(node.key);
    if (node.selectable) onSelect(node);
    else if (node.children?.length) toggle(node.key, collapsed.has(node.key));
  };

  const openMenu = (node: TreeNode, x: number, y: number) => {
    const items = menu?.(node) ?? [];
    if (!items.length) return false;
    setFocusKey(node.key);
    setMenuAt({ key: node.key, x, y, items });
    return true;
  };
  const closeMenu = useCallback((refocus: boolean) => {
    setMenuAt((open) => {
      if (open && refocus) {
        const el = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-node]') ?? []).find((e) => e.dataset.node === open.key);
        el?.focus();
      }
      return null;
    });
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, node: TreeNode) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      const rect = event.currentTarget.firstElementChild?.getBoundingClientRect();
      if (rect && openMenu(node, rect.left + 24, rect.bottom)) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    const index = flat.findIndex((f) => f.node.key === node.key);
    const hasChildren = Boolean(node.children?.length);
    const open = !collapsed.has(node.key);
    let handled = true;
    switch (event.key) {
      case 'ArrowDown': move(flat[index + 1]?.node.key); break;
      case 'ArrowUp': move(flat[index - 1]?.node.key); break;
      case 'Home': move(flat[0]?.node.key); break;
      case 'End': move(flat[flat.length - 1]?.node.key); break;
      case 'ArrowRight':
        if (hasChildren && !open) toggle(node.key, true);
        else if (hasChildren) move(node.children?.[0]?.key);
        break;
      case 'ArrowLeft':
        if (hasChildren && open) toggle(node.key, false);
        else move(flat[index]?.parent ?? undefined);
        break;
      case 'Enter':
      case ' ':
        activate(node);
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const render = (items: TreeNode[], level: number) =>
    items.map((node) => {
      const expandable = Boolean(node.children?.length);
      const open = !collapsed.has(node.key);
      const selected = node.key === selectedKey;
      const draggable = Boolean(drag?.canDrag(node));
      const droppable = (source: string | null) => Boolean(drag && source && source !== node.key && drag.canDrop(source, node));
      return (
        <li
          key={node.key}
          role="treeitem"
          data-node={node.key}
          aria-level={level}
          aria-selected={node.selectable ? selected : undefined}
          aria-expanded={expandable ? open : undefined}
          tabIndex={node.key === tabKey ? 0 : -1}
          onKeyDown={(event) => onKeyDown(event, node)}
          className="list-none outline-none [&:focus-visible>div]:outline-2 [&:focus-visible>div]:outline-brand"
        >
          <div
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 text-sm',
              selected ? 'bg-brand-light font-semibold text-brand' : 'text-ink hover:bg-slate-050',
              draggable && 'cursor-grab',
              dragKey === node.key && 'opacity-50',
              overKey === node.key && 'bg-brand-light outline-2 outline-dashed outline-brand',
              menuAt?.key === node.key && !selected && 'bg-slate-050',
            )}
            style={{ paddingInlineStart: `${(level - 1) * 16 + 8}px` }}
            onClick={() => activate(node)}
            onContextMenu={menu ? (event) => {
              if (openMenu(node, event.clientX, event.clientY)) event.preventDefault();
            } : undefined}
            draggable={draggable || undefined}
            onDragStart={draggable ? (event) => {
              event.dataTransfer.setData('text/plain', node.key);
              event.dataTransfer.effectAllowed = 'move';
              setDragKey(node.key);
            } : undefined}
            onDragEnd={drag ? endDrag : undefined}
            onDragOver={drag ? (event) => {
              if (!droppable(dragKey)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              if (overKey !== node.key) setOverKey(node.key);
            } : undefined}
            onDragLeave={drag ? () => { if (overKey === node.key) setOverKey(null); } : undefined}
            onDrop={drag ? (event) => {
              event.preventDefault();
              const source = dragKey;
              endDrag();
              if (source && droppable(source)) drag.onDrop(source, node);
            } : undefined}
          >
            <span aria-hidden="true" className="inline-flex h-5 w-5 shrink-0 items-center justify-center" onClick={(event) => { if (expandable) { event.stopPropagation(); toggle(node.key, !open); } }}>
              {expandable && <ChevronDownIcon className={cn('h-4 w-4 transition-transform', !open && '-rotate-90')} />}
            </span>
            <span className="min-w-0 flex-1 truncate">{node.label}</span>
            {node.meta && <span className="shrink-0 text-xs text-ink-soft">{node.meta}</span>}
          </div>
          {expandable && open && <ul role="group" className="m-0 p-0">{render(node.children ?? [], level + 1)}</ul>}
        </li>
      );
    });

  return (
    <>
      <ul ref={root} role="tree" aria-label={label} className="m-0 p-0">
        {render(nodes, 1)}
      </ul>
      {menuAt && <TreeMenu at={menuAt} label={menuLabel} onClose={closeMenu} />}
    </>
  );
}
