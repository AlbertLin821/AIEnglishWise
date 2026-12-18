import { useEffect, useRef, useState, type FormEvent } from 'react';
import { examsApi } from '../api';

export default function WritingExamCopyDialog({ sourceId, classes, locale, onClose, onCopied }: { sourceId: number; classes: Array<{ id: number; name: string }>; locale: 'zh-TW' | 'en'; onClose: () => void; onCopied: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), request = useRef({ body: '', id: crypto.randomUUID() });
  const [selected, setSelected] = useState<number[]>([]), [school, setSchool] = useState(''), [folder, setFolder] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const t = locale === 'en' ? { title: 'Copy assessment', help: 'Choose the destination classes. Questions and examples are copied. Student responses, scores and source permissions are excluded.', classes: 'Destination classes', school: 'School category (optional)', folder: 'Folder (optional)', copy: 'Create draft copy', cancel: 'Cancel', working: 'Copying…', error: 'Copy failed. Retry with the same selection.' } : { title: '複製考卷', help: '選擇目標班級，複製題目與範例。學生答案、成績及原班級權限不會複製。', classes: '目標班級', school: '學校分類（選填）', folder: '資料夾（選填）', copy: '建立草稿副本', cancel: '取消', working: '複製中…', error: '複製未完成，請保留選擇後重試。' };
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; dialog.current?.showModal(); return () => { if (previous?.isConnected) previous.focus(); }; }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy || !selected.length) return;
    const input = { classIds: [...selected].sort((a,b) => a-b), schoolName: school, folderName: folder };
    const body = JSON.stringify(input); if (request.current.body !== body) request.current = { body, id: crypto.randomUUID() };
    setBusy(true); setError('');
    try { await examsApi.copy(sourceId, { ...input, requestId: request.current.id }); onCopied(); onClose(); }
    catch { setError(t.error); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="card modal-card exam-copy" aria-labelledby="copy-exam-title" onCancel={event => { if (busy) event.preventDefault(); else onClose(); }} onClose={onClose}>
    <h2 id="copy-exam-title">{t.title}</h2><p className="text-secondary mb-lg">{t.help}</p><form onSubmit={submit} aria-busy={busy}>
      <fieldset className="form-group" disabled={busy}><legend className="form-label">{t.classes}</legend><p className="text-sm text-secondary mb-sm" role="status">{!classes.length ? (locale === 'en' ? 'Create a class before copying.' : '請先建立可用的班級。') : selected.length ? (locale === 'en' ? `Selected classes · ${selected.length}` : `已選 ${selected.length} 個班級`) : (locale === 'en' ? 'Select at least one class.' : '請至少選擇一個班級。')}</p><div className="exam-class-options">{classes.map(item => <label key={item.id} className="flex items-center gap-sm"><input type="checkbox" checked={selected.includes(item.id)} onChange={() => setSelected(value => value.includes(item.id) ? value.filter(id => id !== item.id) : [...value, item.id])} />{item.name}</label>)}</div></fieldset>
      <div className="form-group"><label className="form-label" htmlFor="copy-school">{t.school}</label><input className="form-input" id="copy-school" value={school} maxLength={120} disabled={busy} onChange={event => setSchool(event.target.value)} /></div>
      <div className="form-group"><label className="form-label" htmlFor="copy-folder">{t.folder}</label><input className="form-input" id="copy-folder" value={folder} maxLength={120} disabled={busy} onChange={event => setFolder(event.target.value)} /></div>
      {error && <p role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>{t.cancel}</button><button type="submit" className="btn btn-primary" disabled={busy || !selected.length}>{busy ? t.working : t.copy}</button></div>
    </form>
  </dialog>;
}
