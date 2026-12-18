import { useState, useRef, useEffect, type ReactNode } from 'react';

type Room = { id: string | number; name: string };
type Input = {
  name: string;
  description?: string;
  teacherEmail?: string;
  assistantEmails: string[];
  students: string[];
};
export function ClassTools({
  locale,
  rooms,
  current,
  credits,
  create,
  speaking = false,
}: {
  locale: string;
  rooms: Room[];
  current?: Room;
  credits: (room: Room) => ReactNode;
  create?: (input: Input) => Promise<void>;
  speaking?: boolean;
}) {
  const t = (zh: string, en: string, vi: string) =>
    locale === 'en' ? en : locale === 'vi' ? vi : zh;
  const [mode, setMode] = useState<'create' | 'credits'>();
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (mode) ref.current?.showModal();
  }, [mode]);
  const start = t('新增班級', 'New class', 'Thêm lớp');
  const points = t('班級點數', 'Class credits', 'Tín dụng lớp');
  const close = t('關閉', 'Close', 'Đóng');
  const room = current ?? rooms.find((r) => String(r.id) === id);
  return (
    <>
      {create && (
        <button
          type="button"
          className="ct-add class-icon" style={speaking ? { background: 'var(--color-brand)', borderColor: 'var(--color-brand)' } : undefined} title={start} aria-label={start}
          aria-haspopup="dialog"
          onClick={() => {
            setError('');
            setMode('create');
          }}
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M12 3v18M3 12h18"/></svg>
        </button>
      )}
      <button
        type="button"
        className="ct-money"
        title={points}
        aria-label={points}
        aria-haspopup="dialog"
        onClick={() => {
          setId('');
          setMode('credits');
        }}
      >
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9.5" />
          <path d="M12 5.7v12.6M15 8H10.8a2 2 0 0 0 0 4h2.4a2 2 0 0 1 0 4H9" />
        </svg>
        {points}
      </button>
      {mode && (
        <dialog
          className="ct-dialog"
          ref={ref}
          aria-label={mode === 'create' ? start : points}
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
          onClose={(e) => {
            if (e.target === ref.current) setMode(undefined);
          }}
        >
          <header>
            <h2>{mode === 'create' ? start : points}</h2>
            <button
              type="button"
              aria-label={close}
              disabled={busy}
              onClick={() => ref.current?.close()}
            >
              ×
            </button>
          </header>
          {mode === 'credits' ? (
            <>
              {!current &&
                (rooms.length ? (
                  <label>
                    {t('班級', 'Class', 'Lớp')}
                    <select value={id} onChange={(e) => setId(e.target.value)}>
                      <option value="">{t('選擇班級', 'Select class', 'Chọn lớp')}</option>
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p>{t('尚無班級', 'No classes yet', 'Chưa có lớp')}</p>
                ))}
              {speaking && !room && !!rooms.length && (
                <p>{t('選擇班級後可查看點數餘額。', 'Select a class to view its credit balance.', 'Chọn lớp để xem số dư điểm.')}</p>
              )}
              {room && credits(room)}
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy || !create) return;
                const data = new FormData(e.currentTarget);
                const value = (key: string) => String(data.get(key) ?? '').trim();
                const list = (key: string) =>
                  Array.from(
                    new Set(
                      value(key)
                        .split(/[\n,;，；]+/)
                        .map((v) => v.trim())
                        .filter(Boolean),
                    ),
                  );
                setBusy(true);
                setError('');
                try {
                  await create({
                    name: value('name'),
                    teacherEmail: value('teacher') || undefined,
                    assistantEmails: list('team'),
                    students: list('students'),
                    ...(!speaking ? { description: value('description') } : {}),
                  });
                  ref.current?.close();
                } catch (e) {
                  setError(
                    e instanceof Error
                      ? e.message
                      : t('無法新增班級', 'Could not create class', 'Không thể tạo lớp'),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <fieldset disabled={busy}>
                <label>
                  {t('班級名稱（必填）', 'Class name (required)', 'Tên lớp (bắt buộc)')}
                  <input
                    id="new-class-name"
                    name="name"
                    required
                    pattern=".*\S.*"
                    maxLength={120}
                    autoFocus
                  />
                </label>
                {!speaking && (
                  <label>
                    {t('班級說明（選填）', 'Description (optional)', 'Mô tả (tùy chọn)')}
                    <input name="description" />
                  </label>
                )}
                <label>
                  {t('授課老師 Email（選填）', 'Teacher email (optional)', 'Email giáo viên (tùy chọn)')}
                  <input
                    name="teacher"
                    type="email"
                    placeholder={t('留空由我授課', 'Defaults to me', 'Mặc định là tôi')}
                  />
                </label>
                <label>
                  {t(
                    '共同授課老師 Email（選填）',
                    'Additional teacher emails (optional)',
                    'Email giáo viên khác (tùy chọn)',
                  )}
                  <textarea name="team" rows={2} />
                </label>
                <label>
                  {speaking
                    ? t('學生 Email', 'Student emails', 'Email học sinh')
                    : t('學生學號', 'Student IDs', 'Mã học sinh')}
                  <textarea name="students" rows={3} placeholder={t('選填，每行一位', 'Optional, one per line', 'Tùy chọn, mỗi dòng một người')} />
                </label>
                <small>
                  {t(
                    '請填既有帳號，每行一位。學生也可以稍後加入。',
                    'Use existing accounts, one per line. Students can join later.',
                    'Nhập tài khoản đã có, mỗi dòng một người. Có thể thêm học sinh sau.',
                  )}
                </small>
                {error && <p role="alert">{error}</p>}
                <footer>
                  <button type="button" onClick={() => ref.current?.close()}>
                    {t('取消', 'Cancel', 'Hủy')}
                  </button>
                  <button className="ct-add" style={speaking ? { background: 'var(--color-brand)', borderColor: 'var(--color-brand)' } : undefined} type="submit">
                    {start}
                  </button>
                </footer>
              </fieldset>
            </form>
          )}
        </dialog>
      )}
    </>
  );
}

export type ClassLayout = 'list' | 'cards' | 'columns';

export function ClassViews({locale, value, change}: {
  locale: string;
  value: ClassLayout;
  change: (layout: ClassLayout) => void;
}) {
  const t = (zh: string, en: string, vi: string) => locale === 'vi' ? vi : locale === 'en' ? en : zh;
  const modes = [
    ['list', t('詳細資料','Details','Danh sách'), 'M3 5h2m3 0h13M3 12h2m3 0h13M3 19h2m3 0h13'],
    ['cards', t('圖示','Icons','Thẻ'), 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
    ['columns', t('分欄顯示','Columns','Cột'), 'M3 3h18v18H3zM10 3v18M3 9h7M3 15h7'],
  ] as const;
  return <div className="class-views" role="group" aria-label={t('班級檢視','Class layout','Hiển thị lớp')}>
    {modes.map(([key, title, path]) => (
      <button key={key} type="button" title={title} aria-label={title} aria-pressed={key===value} onClick={()=>change(key)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={path}/></svg>
      </button>
    ))}
  </div>;
}
