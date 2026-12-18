import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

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

interface Props {
  label: string;
  nodes: TreeNode[];
  selectedKey: string | null;
  onSelect: (node: TreeNode) => void;
}

function visible(nodes: TreeNode[], collapsed: Set<string>, parent: string | null, level: number, out: { node: TreeNode; parent: string | null; level: number }[]) {
  for (const node of nodes) {
    out.push({ node, parent, level });
    if (node.children?.length && !collapsed.has(node.key)) visible(node.children, collapsed, node.key, level + 1, out);
  }
  return out;
}

/** WAI-ARIA tree: arrow keys move, right and left expand and collapse, Enter selects. */
export function TreeBox({ label, nodes, selectedKey, onSelect }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [focusKey, setFocusKey] = useState<string | null>(null);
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

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, node: TreeNode) => {
    if (event.target !== event.currentTarget) return;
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
            )}
            style={{ paddingInlineStart: `${(level - 1) * 16 + 8}px` }}
            onClick={() => activate(node)}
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
    <ul ref={root} role="tree" aria-label={label} className="m-0 p-0">
      {render(nodes, 1)}
    </ul>
  );
}
