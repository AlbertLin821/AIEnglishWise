import { useEffect, useRef, useState } from 'react';
import { CheckSquare, Square, ChevronDown } from 'lucide-react';

export default function SearchMultiSelect({ label, options, selected, onChange }: {
  label: string; options: { id: number; label: string }[]; selected: number[]; onChange: (ids: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const visible = options.filter(option => option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <div ref={root} className="search-multi" onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
    <button type="button" className="form-input search-multi__trigger" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>{selected.length ? options.filter(o => selected.includes(o.id)).map(o => o.label).join('、') : '請選擇'}</span><ChevronDown size={16} />
    </button>
    {open && <div className="search-multi__menu">
      <div className="flex gap-sm"><input autoFocus type="search" className="form-input" aria-label={`搜尋${label}`} placeholder={`搜尋${label}`} value={query} onChange={e => setQuery(e.target.value)} />
        <button type="button" className="btn btn-secondary" aria-label="全選" title="全選" onClick={() => onChange(options.map(o => o.id))}><CheckSquare size={18} /></button>
        <button type="button" className="btn btn-secondary" aria-label="取消全選" title="取消全選" onClick={() => onChange([])}><Square size={18} /></button>
      </div>
      <div className="search-multi__options">{visible.map(option => <label key={option.id} className="search-multi__option"><input type="checkbox" checked={selected.includes(option.id)} onChange={() => onChange(selected.includes(option.id) ? selected.filter(id => id !== option.id) : [...selected, option.id])} />{option.label}</label>)}{!visible.length && <p>沒有符合的選項</p>}</div>
    </div>}
  </div>;
}
