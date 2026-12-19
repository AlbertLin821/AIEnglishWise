import { useRef, useState, type FormEvent } from 'react';
import { examsApi } from '../api';
import { StaffDialog } from '../../../speaking/packages/ui/src/components/StaffPatterns';

type CopyLocale = 'zh-TW' | 'en' | 'vi';

const words = {
  'zh-TW': {
    title: '複製考卷',
    help: '選擇目標班級，複製題目與範例。學生答案、成績及原班級權限不會複製。',
    classes: '目標班級',
    required: '必填',
    none: '請先建立可用的班級。',
    pick: '請至少選擇一個班級。',
    picked: (count: number) => `已選 ${count} 個班級`,
    school: '學校分類',
    folder: '資料夾',
    optional: '選填',
    copy: '建立草稿副本',
    cancel: '取消',
    working: '複製中…',
    error: '複製未完成，請保留選擇後重試。',
  },
  en: {
    title: 'Copy assessment',
    help: 'Choose the destination classes. Questions and examples are copied. Student responses, scores and source permissions are excluded.',
    classes: 'Destination classes',
    required: 'Required',
    none: 'Create a class before copying.',
    pick: 'Select at least one class.',
    picked: (count: number) => `Selected classes · ${count}`,
    school: 'School category',
    folder: 'Folder',
    optional: 'Optional',
    copy: 'Create draft copy',
    cancel: 'Cancel',
    working: 'Copying…',
    error: 'Copy failed. Retry with the same selection.',
  },
  vi: {
    title: 'Sao chép bài thi',
    help: 'Chọn lớp đích. Câu hỏi và ví dụ được sao chép. Bài làm, điểm và quyền của lớp gốc không được sao chép.',
    classes: 'Lớp đích',
    required: 'Bắt buộc',
    none: 'Hãy tạo lớp trước khi sao chép.',
    pick: 'Chọn ít nhất một lớp.',
    picked: (count: number) => `Đã chọn ${count} lớp`,
    school: 'Trường',
    folder: 'Thư mục',
    optional: 'Không bắt buộc',
    copy: 'Tạo bản nháp',
    cancel: 'Hủy',
    working: 'Đang sao chép…',
    error: 'Chưa sao chép xong. Giữ lựa chọn và thử lại.',
  },
} as const;

export default function WritingExamCopyDialog({ sourceId, classes, locale, onClose, onCopied }: { sourceId: number; classes: Array<{ id: number; name: string }>; locale: CopyLocale; onClose: () => void; onCopied: () => void }) {
  const request = useRef({ body: '', id: crypto.randomUUID() });
  const [selected, setSelected] = useState<number[]>([]), [school, setSchool] = useState(''), [folder, setFolder] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const t = words[locale] ?? words['zh-TW'];
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy || !selected.length) return;
    const input = { classIds: [...selected].sort((a,b) => a-b), schoolName: school, folderName: folder };
    const body = JSON.stringify(input); if (request.current.body !== body) request.current = { body, id: crypto.randomUUID() };
    setBusy(true); setError('');
    try { await examsApi.copy(sourceId, { ...input, requestId: request.current.id }); onCopied(); onClose(); }
    catch { setError(t.error); }
    finally { setBusy(false); }
  }
  return (
    <StaffDialog
      open
      title={t.title}
      onClose={onClose}
      busy={busy}
      locale={locale}
      className="exam-copy-dialog"
      onSubmit={submit}
      footer={<>
        <button type="button" className="staff-btn" disabled={busy} onClick={onClose}>{t.cancel}</button>
        <button type="submit" className="staff-btn staff-btn--primary" disabled={busy || !selected.length}>{busy ? t.working : t.copy}</button>
      </>}
    >
      <div className="staff-form" aria-busy={busy}>
        <p className="staff-heading__desc">{t.help}</p>
        <fieldset className="exam-dialog-classes" disabled={busy}>
          <legend className="staff-field__label">{t.classes}<span className="staff-field__required">{t.required}</span></legend>
          <p className="staff-field__help" role="status">{!classes.length ? t.none : selected.length ? t.picked(selected.length) : t.pick}</p>
          {classes.length > 0 && (
            <div className="exam-class-options">
              {classes.map(item => (
                <label key={item.id}>
                  <input type="checkbox" checked={selected.includes(item.id)} onChange={() => setSelected(value => value.includes(item.id) ? value.filter(id => id !== item.id) : [...value, item.id])} />
                  <span>{item.name}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="copy-school">{t.school}<span className="staff-field__required">{t.optional}</span></label>
          <input className="staff-input" id="copy-school" value={school} maxLength={120} disabled={busy} onChange={event => setSchool(event.target.value)} />
        </div>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="copy-folder">{t.folder}<span className="staff-field__required">{t.optional}</span></label>
          <input className="staff-input" id="copy-folder" value={folder} maxLength={120} disabled={busy} onChange={event => setFolder(event.target.value)} />
        </div>
        {error && <p className="staff-field__error" role="alert">{error}</p>}
      </div>
    </StaffDialog>
  );
}
