import { useEffect, useId, useRef, useState } from 'react';
import { CheckSquare, Square, ChevronDown } from 'lucide-react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';

export default function SearchMultiSelect({ label, options, selected, onChange }: {
  label: string; options: { id: number; label: string }[]; selected: number[]; onChange: (ids: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { locale } = useTeacherLocale();
  const copy = locale === 'en' ? { choose: 'Please select', search: `Search ${label}`, all: 'Select all search results', clear: 'Clear all selections', empty: 'No matching options', count: `${selected.length} selected` } : { choose: '請選擇', search: `搜尋${label}`, all: '全選搜尋結果', clear: '清除全部選擇', empty: '沒有符合的選項', count: `已選取 ${selected.length} 項` };
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const countId = useId();
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const visible = options.filter(option => option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <div ref={root} className="search-multi" onKeyDown={event => { if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); } }}>
    <button ref={trigger} type="button" className="form-input search-multi__trigger" aria-label={label} aria-describedby={countId} aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(!open)}>
      <span>{selected.length ? options.filter(o => selected.includes(o.id)).map(o => o.label).join(locale === 'en' ? ', ' : '、') : copy.choose}</span><ChevronDown size={16} />
    </button>
    <span id={countId} className="text-secondary text-sm" role="status">{copy.count}</span>
    {open && <div id={menuId} className="search-multi__menu" role="group" aria-label={label}>
      <div className="flex gap-sm"><input autoFocus type="search" className="form-input" aria-label={copy.search} placeholder={copy.search} value={query} onChange={e => setQuery(e.target.value)} />
        <button type="button" className="btn btn-secondary" aria-label={copy.all} title={copy.all} disabled={!visible.length} onClick={() => onChange([...new Set([...selected, ...visible.map(o => o.id)])])}><CheckSquare size={18} /></button>
        <button type="button" className="btn btn-secondary" aria-label={copy.clear} title={copy.clear} disabled={!selected.length} onClick={() => onChange([])}><Square size={18} /></button>
      </div>
      <div className="search-multi__options">{visible.map(option => <label key={option.id} className="search-multi__option"><input type="checkbox" checked={selected.includes(option.id)} onChange={() => onChange(selected.includes(option.id) ? selected.filter(id => id !== option.id) : [...selected, option.id])} />{option.label}</label>)}{!visible.length && <p role="status">{copy.empty}</p>}</div>
    </div>}
  </div>;
}
