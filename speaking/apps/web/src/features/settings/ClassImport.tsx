import { useRef, useState } from 'react';
import { Button } from '@speakingwise/ui';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';

export function ClassImport({ locale }: { locale: string }) {
  const label = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [duplicates, setDuplicates] = useState(0);
  const client = useQueryClient();
  const fail = label(
    '請確認第一欄為班級名稱，每次 1 至 500 班，每個名稱最多 120 字。',
    'Use class names in column one, up to 500 rows and 120 characters per name.',
    'Cột đầu là tên lớp, tối đa 500 hàng và 120 ký tự mỗi tên.',
  );
  async function read(file: File) {
    setBusy(true);
    setValue('');
    setPreview([]);
    setMessage('');
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error();
      const bytes = await file.arrayBuffer();
      if (/\.txt$/i.test(file.name)) setValue(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      else {
        const x = await import('xlsx');
        const book = x.read(bytes);
        const rows = x.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]!]!, {
          header: 1,
          raw: false,
        });
        setValue(rows.map((row) => row[0] ?? '').join('\n'));
      }
    } catch {
      setMessage(fail);
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (busy) return;
    setMessage('');
    if (!preview.length) {
      const names = value
        .split(/\r?\n/)
        .map((row) => row.split('\t')[0]!.trim())
        .filter(Boolean);
      if (/^(班級名稱|班級|class( name)?|name)$/i.test(names[0] ?? '')) names.shift();
      if (!names.length || names.length > 500 || names.some((n) => n.length > 120)) {
        setMessage(fail);
        return;
      }
      const unique = [...new Set(names)];
      setDuplicates(names.length - unique.length);
      setPreview(unique);
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ created: number; skipped: number }>('/teaching/classes/import', {
        names: preview,
      });
      setMessage(
        label('新增', 'Created', 'Đã tạo') +
          ' ' +
          res.created +
          ' · ' +
          label('略過既有班級', 'Skipped existing', 'Bỏ qua lớp đã có') +
          ' ' +
          res.skipped,
      );
      setPreview([]);
      setValue('');
      for (const key of ['classes', 'account-classes', 'bank-classes', 'staff-overview'])
        void client.invalidateQueries({ queryKey: [key] });
    } catch {
      setMessage(label('匯入失敗，請稍後再試。', 'Import failed. Retry.', 'Nhập thất bại. Thử lại.'));
    } finally {
      setBusy(false);
    }
  }
  const importLabel = label('匯入班級', 'Import classes', 'Nhập lớp');
  return (
    <>
      <button
        className="ct-money"
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <svg
          width="20"
          height="20"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 2v13m-5-5 5 5 5-5M8 5H4Q2 5 2 7V18Q2 20 4 20H20Q22 20 22 18V7Q22 5 20 5H16" />
        </svg>
        {importLabel}
      </button>
      <dialog
        ref={dialog}
        className="ct-dialog"
        aria-labelledby="import-classes-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header>
          <h2 id="import-classes-title">{importLabel}</h2>
          <button
            type="button"
            aria-label={label('關閉', 'Close', 'Đóng')}
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </header>
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
          {!preview.length ? (
            <>
              <label>
                {label('選取檔案（選填）', 'Choose a file (optional)', 'Chọn tệp (không bắt buộc)')}
                <span className="font-normal">Excel / TXT (UTF-8) · 5 MB</span>
                <input
                  type="file"
                  className="block max-w-full"
                  accept=".xlsx,.xls,.txt"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void read(f);
                  }}
                />
              </label>
              <label>
                {label('班級名稱', 'Class names', 'Tên lớp')}
                <span className="font-normal">
                  {label(
                    '每行一個班級名稱。重複班名只建立一次。',
                    'One class per line. Duplicates are skipped.',
                    'Mỗi dòng một tên lớp. Bỏ qua tên trùng.',
                  )}
                </span>
                <textarea
                  className="block w-full rounded-md border border-line p-3"
                  rows={5}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setPreview([]);
                    setMessage('');
                  }}
                />
              </label>
            </>
          ) : (
            <>
              <p className="font-medium" role="status">
                {label('待匯入班級', 'Classes to import', 'Lớp cần nhập')} ({preview.length})
                {duplicates > 0 &&
                  ' · ' +
                    label('已略過重複列', 'Duplicate rows skipped', 'Dòng trùng đã bỏ qua') +
                    ' (' +
                    duplicates +
                    ')'}
              </p>
              <ol className="max-h-56 list-decimal overflow-auto rounded-md border border-line py-2 pl-10 pr-3">
                {preview.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ol>
            </>
          )}
          {message && <p role="status">{message}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            {preview.length > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  setPreview([]);
                  setMessage('');
                }}
              >
                {label('修改名單', 'Edit list', 'Sửa danh sách')}
              </Button>
            )}
            <Button onClick={() => void submit()} disabled={busy || !value.trim()}>
              {preview.length
                ? label('確認匯入', 'Confirm import', 'Xác nhận nhập') + ' (' + preview.length + ')'
                : label('檢視資料', 'Preview', 'Xem trước')}
            </Button>
          </div>
        </fieldset>
      </dialog>
    </>
  );
}
