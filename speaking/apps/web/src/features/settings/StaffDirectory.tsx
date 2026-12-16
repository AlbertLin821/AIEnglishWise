import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { StaffNotices } from '@speakingwise/ui';
import { Button, Panel, ErrorState, LoadingState, Field, EmptyState } from '@speakingwise/ui';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { useLocale } from '../../lib/locale';

type Account = {
  id: string;
  name: string;
  email: string;
  role: string;
  schoolName: string;
  memberships: { classroom: { name: string } }[];
};
type Notice = { id?: string; title: string; content: string; isActive: boolean };
const empty: Notice = { title: '', content: '', isActive: true };
function useLabels() {
  const locale = useLocale((state) => state.locale);
  return (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
}
export function StaffDirectory({
  students = false,
  onEdit,onPoints,
}: {
  onPoints?:(id:string)=>void;
  students?: boolean;
  onEdit?: (email: string, role: string) => void;
}) {
  const label = useLabels();
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['directory', students],
    queryFn: () => api.get<Account[]>('/teaching/accounts?students=' + students),
  });
  const rows = (query.data ?? []).filter((row) =>
    [row.name, row.email, row.schoolName].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <Panel
      title={
        students
          ? label('全校學生', 'All students', 'Tất cả học sinh')
          : label('教職員帳號', 'Staff accounts', 'Tài khoản nhân viên')
      }
      headerVariant="band"
    >
      <Field
        label={label('搜尋姓名或 Email', 'Search by name or email', 'Tìm tên hoặc email')}
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(0);
        }}
      />
      {query.isPending ? (
        <LoadingState label={t('common.loading')} />
      ) : query.isError ? (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t('common.empty')} />
      ) : (
        <>
          <ul className="divide-y divide-line">
            {rows.slice(page * 20, page * 20 + 20).map((row) => (
              <li className="grid min-w-0 gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(7rem,1fr)_14rem] sm:items-center" key={row.id}>
                <span className="min-w-0 wrap-anywhere">
                  {row.name} · {row.email}
                </span>
                <span>
                  {students
                    ? [row.schoolName, ...row.memberships.map((m) => m.classroom.name)].filter(Boolean).join(' · ')
                    : row.role === 'ADMIN'
                      ? label('管理員', 'Admin', 'Quản trị viên')
                      : label('老師', 'Teacher', 'Giáo viên')}
                </span>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                {onPoints && row.role === 'TEACHER' && (
                  <Button variant="outline" aria-haspopup="dialog" onClick={()=>onPoints(row.id)}>{label('點數','Credits','Tín dụng')}</Button>
                )}
                {onEdit && (
                  <Button variant="outline" onClick={() => onEdit(row.email, row.role)}>
                    {t('manage.edit')}
                  </Button>
                )}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-3">
            <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
              {label('上一頁', 'Previous', 'Trước')}
            </Button>
            {page + 1} / {Math.ceil(rows.length / 20)}
            <Button variant="outline" disabled={(page + 1) * 20 >= rows.length} onClick={() => setPage(page + 1)}>
              {label('下一頁', 'Next', 'Sau')}
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
}

export function Announcements({ manage = false }: { manage?: boolean }) {
  const label = useLabels();
  const { t } = useTranslation();
  const locale = useLocale((state) => state.locale);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const query = useQuery({
    queryKey: ['notices', manage],
    queryFn: () => api.get<Notice[]>('/teaching/announcements'),
  });
  async function save(id?: string) {
    if (
      busy ||
      (id &&
        !window.confirm(
          label('確定刪除公告？', 'Delete announcement?', 'Xóa thông báo?') +
            ' ' +
            query.data?.find((row) => row.id === id)?.title,
        ))
    )
      return;
    setBusy(true);
    setError(false);
    try {
      if (id) await api.delete('/teaching/announcements/' + id);
      else await api.post('/teaching/announcements', draft);
      if (!id || id === draft.id) {
        setDraft(empty);
        setEditing(false);
      }
      await query.refetch();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (!manage && !query.data?.length) return null;
  return (
    <section className="flex min-w-0 flex-col gap-4">
      {!manage && <h2>{label('公告', 'Announcements', 'Thông báo')}</h2>}
      {manage && !editing && (
        <div className="staff-actions">
          <Button onClick={() => setEditing(true)}>
            {label('新增公告', 'New announcement', 'Thêm thông báo')}
          </Button>
        </div>
      )}
      {manage && editing && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field
            autoFocus
            label={label('標題', 'Title', 'Tiêu đề')}
            value={draft.title}
            required
            maxLength={150}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <label>
            {label('內容', 'Content', 'Nội dung')}
            <textarea
              className="block w-full rounded-md border border-line p-3"
              rows={4}
              required
              maxLength={5000}
              value={draft.content}
              onChange={(e) => setDraft({ ...draft, content: e.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.isActive}
              onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
            />{' '}
            {label('顯示在學生首頁', 'Show on student home', 'Hiện ở trang chủ học sinh')}
          </label>
          <div>
            <Button type="submit" disabled={busy}>
              {t('manage.save')}
            </Button>{' '}
            {editing && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft(empty);
                  setEditing(false);
                }}
              >
                {t('common.cancel')}
              </Button>
            )}
          </div>
        </form>
      )}
      {query.isPending && <LoadingState label={t('common.loading')} />}
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
      {error && <p role="alert">{t('common.error')}</p>}
      {manage && query.data?.length === 0 && (
        <div className="border-t border-line pt-4">
          <h3 className="font-semibold">{label('公告清單', 'Announcements', 'Danh sách thông báo')}</h3>
          <p className="mt-2 text-sm text-ink-soft">{editing
            ? label('儲存後，第一則公告會出現在這裡。', 'Save your first announcement to see it here.', 'Lưu thông báo đầu tiên để xem tại đây.')
            : label('目前沒有公告。選擇「新增公告」開始撰寫。', 'Choose New announcement to write your first post.', 'Chọn Thêm thông báo để viết thông báo đầu tiên.')}</p>
        </div>
      )}
      {manage
        ? !editing && !!query.data?.length && (
            <StaffNotices
              items={query.data ?? []}
              locale={locale}
              busy={busy}
              edit={(n) => {
                setDraft(n);
                setEditing(true);
              }}
              remove={(n) => {
                if (n.id) void save(n.id);
              }}
            />
          )
        : query.data?.map((n) => (
            <article key={n.id} className="rounded-md border border-line bg-brand-lighter p-4">
              <h3 className="break-words font-semibold">{n.title}</h3>
              <p className="mt-2 whitespace-pre-wrap break-words">{n.content}</p>
            </article>
          ))}
    </section>
  );
}
