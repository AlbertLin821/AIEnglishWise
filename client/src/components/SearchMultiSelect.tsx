import { useCallback, useEffect, useId, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckSquare, Square, ChevronDown } from 'lucide-react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { useAnchoredMenu } from '../hooks/useAnchoredMenu';

export default function SearchMultiSelect({ label, options, selected, onChange }: {
  label: string; options: { id: number; label: string }[]; selected: number[]; onChange: (ids: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const { locale,interfaceLocale } = useTeacherLocale();
  const copy = interfaceLocale==='vi'?{choose:'Chọn',search:'Tìm '+label,all:'Chọn tất cả kết quả',clear:'Bỏ chọn tất cả',empty:'Không tìm thấy',count:'Đã chọn '+selected.length}:locale === 'en' ? { choose: 'Please select', search: `Search ${label}`, all: 'Select all search results', clear: 'Clear all selections', empty: 'No matching options', count: `${selected.length} selected` } : { choose: '請選擇', search: `搜尋${label}`, all: '全選搜尋結果', clear: '清除全部選擇', empty: '沒有符合的選項', count: `已選取 ${selected.length} 項` };
  const focusSearch = useCallback((popup: HTMLDivElement) => {
    popup.querySelector('input')?.focus({ preventScroll: true });
  }, []);
  const { trigger, panel } = useAnchoredMenu(open, 'bottom-start', focusSearch);
  const menuId = useId();
  const countId = useId();
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [open, panel, trigger]);

  const visible = options.filter(option => option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const tabStop = visible.some(option => option.id === focusedId) ? focusedId : visible[0]?.id;

  function toggle(id: number) {
    onChange(selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id]);
  }

  function handlePanelKey(event: KeyboardEvent<HTMLDivElement>) {
    const popup = event.currentTarget;
    const target = event.target as HTMLElement;
    const items = Array.from(popup.querySelectorAll<HTMLElement>('[role="option"]'));
    const index = items.indexOf(target);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (event.key === 'Tab') {
      const stops = popup.querySelectorAll<HTMLElement>('input, button:not(:disabled), [role="option"][tabindex="0"]');
      if (target === stops[event.shiftKey ? 0 : stops.length - 1]) {
        // The popup is portalled at the end of body. Continue from its trigger in document order.
        trigger.current?.focus();
        setOpen(false);
      }
      return;
    }
    if (!items.length || (index < 0 && target.tagName !== 'INPUT')) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = index < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1)
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next].focus();
    } else if (index >= 0 && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      items[event.key === 'Home' ? 0 : items.length - 1].focus();
    } else if (index >= 0 && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      toggle(visible[index].id);
    }
  }

  return <div className="search-multi">
    <button ref={trigger} type="button" className="form-input search-multi__trigger" aria-label={label} aria-describedby={countId}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? menuId : undefined}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setOpen(true);
        }
      }}
      onClick={() => setOpen(!open)}>
      <span>{selected.length ? options.filter(o => selected.includes(o.id)).map(o => o.label).join(locale === 'en' ? ', ' : '、') : copy.choose}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    {/* The button already shows what is selected; the count is for screen readers. */}
    <span id={countId} className="staff-sr" role="status">{copy.count}</span>
    {open && createPortal(<div ref={panel} id={menuId} className="search-multi__menu" role="dialog" aria-label={label} onKeyDown={handlePanelKey}>
      <div className="search-multi__tools">
        <input type="search" className="form-input" aria-controls={listId} aria-label={copy.search} placeholder={copy.search} value={query} onChange={e => setQuery(e.target.value)} />
        <button type="button" className="btn btn-secondary" aria-label={copy.all} title={copy.all} disabled={!visible.length} onClick={() => onChange([...new Set([...selected, ...visible.map(o => o.id)])])}><CheckSquare size={18} /></button>
        <button type="button" className="btn btn-secondary" aria-label={copy.clear} title={copy.clear} disabled={!selected.length} onClick={() => onChange([])}><Square size={18} /></button>
      </div>
      <div id={listId} className="search-multi__options" role="listbox" aria-multiselectable="true" aria-label={label}>
        {visible.map(option => <div key={option.id} role="option" aria-selected={selected.includes(option.id)}
          className="search-multi__option" tabIndex={option.id === tabStop ? 0 : -1}
          onFocus={() => setFocusedId(option.id)} onClick={event => { event.currentTarget.focus(); toggle(option.id); }}>
          <span className="search-multi__check" aria-hidden="true">{selected.includes(option.id) && <Check size={14} />}</span>
          {option.label}
        </div>)}
      </div>
      {!visible.length && <p role="status">{copy.empty}</p>}
    </div>, document.body)}
  </div>;
}
