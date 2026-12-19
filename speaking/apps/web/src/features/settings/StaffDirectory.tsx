import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { ResultActions, StaffBadge, StaffDialog, StaffEmpty, StaffField } from '@speakingwise/ui';
import { Button, Panel, ErrorState, LoadingState, Field, EmptyState } from '@speakingwise/ui';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { StaffHeaderActions } from './resultsKit';
import './staff-results.css';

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
  onEdit,
}: {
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
  const [removing, setRemoving] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const query = useQuery({
    queryKey: ['notices', manage],
    queryFn: () => api.get<Notice[]>('/teaching/announcements'),
  });
  async function save(id?: string) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      if (id) await api.delete('/teaching/announcements/' + id);
      else await api.post('/teaching/announcements', draft);
      if (!id || id === draft.id) {
        setDraft(empty);
        setEditing(false);
      }
      setRemoving(null);
      await query.refetch();
    } catch {
      setRemoving(null);
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (!manage && !query.data?.length) return null;
  if (!manage) {
    return (
      <section className="flex min-w-0 flex-col gap-4">
        <h2>{label('公告', 'Announcements', 'Thông báo')}</h2>
        {query.data?.map((n) => (
          <article key={n.id} className="rounded-md border border-line bg-brand-lighter p-4">
            <h3 className="break-words font-semibold">{n.title}</h3>
            <p className="mt-2 whitespace-pre-wrap break-words">{n.content}</p>
          </article>
        ))}
      </section>
    );
  }
  const create = label('新增公告', 'New announcement', 'Thêm thông báo');
  const openNew = () => {
    setDraft(empty);
    setError(false);
    setEditing(true);
  };
  const openEdit = (row: Notice) => {
    setDraft(row);
    setError(false);
    setEditing(true);
  };
  const close = () => {
    setDraft(empty);
    setEditing(false);
  };
  const rows = query.data ?? [];
  return (
    <section className="sr-notices">
      <p className="sr-note">
        {label(
          '啟用的公告會顯示在學生首頁最上方。',
          'Active announcements are shown at the top of the student home page.',
          'Thông báo đang bật sẽ hiện ở đầu trang chủ của học sinh.',
        )}
      </p>
      <StaffHeaderActions only="system">
        <Button onClick={openNew}>{create}</Button>
      </StaffHeaderActions>
      {query.isPending && <LoadingState label={t('common.loading')} />}
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
      {error && !editing && (
        <p role="alert" className="sr-notice" data-tone="danger">
          {label('沒有完成，請再試一次。', 'That did not go through. Try again.', 'Chưa thực hiện được. Hãy thử lại.')}
        </p>
      )}
      {query.isSuccess && rows.length === 0 && (
        <StaffEmpty
          title={label('還沒有公告', 'No announcements yet', 'Chưa có thông báo')}
          description={label(
            '寫下第一則公告，學生登入後就會在首頁看到。',
            'Write the first one and students will see it on their home page after signing in.',
            'Hãy viết thông báo đầu tiên, học sinh sẽ thấy trên trang chủ sau khi đăng nhập.',
          )}
          action={<Button variant="outline" onClick={openNew}>{create}</Button>}
        />
      )}
      {rows.length > 0 && (
        <div className="staff-table-wrap">
          <table className="staff-table sr-notices__table" data-narrow="rows">
            <thead>
              <tr>
                <th>{label('公告', 'Announcement', 'Thông báo')}</th>
                <th>{label('狀態', 'Status', 'Trạng thái')}</th>
                <th><span className="staff-sr">{label('操作', 'Actions', 'Thao tác')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-cell="name">
                    {row.title}
                    <span className="staff-table__sub sr-notices__text">{row.content}</span>
                  </td>
                  <td data-cell="status">
                    <StaffBadge tone={row.isActive ? 'success' : 'neutral'}>
                      {row.isActive ? label('顯示中', 'Shown', 'Đang hiện') : label('已停用', 'Hidden', 'Đã ẩn')}
                    </StaffBadge>
                  </td>
                  <td data-cell="actions">
                    <button
                      type="button"
                      className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide"
                      disabled={busy}
                      onClick={() => openEdit(row)}
                    >
                      {label('編輯', 'Edit', 'Chỉnh sửa')}
                    </button>
                    <ResultActions label={row.title + label(' 的操作', ': actions', ': thao tác')}>
                      <button type="button" role="menuitem" disabled={busy} onClick={() => openEdit(row)}>
                        {label('編輯', 'Edit', 'Chỉnh sửa')}
                      </button>
                      <button type="button" role="menuitem" className="text-danger" disabled={busy} onClick={() => setRemoving(row)}>
                        {label('刪除公告', 'Delete announcement', 'Xóa thông báo')}
                      </button>
                    </ResultActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <StaffDialog
        open={editing}
        title={draft.id ? label('編輯公告', 'Edit announcement', 'Sửa thông báo') : create}
        onClose={close}
        busy={busy}
        locale={locale}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        footer={
          <>
            <button type="button" className="staff-btn" disabled={busy} onClick={close}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="staff-btn staff-btn--primary" disabled={busy}>
              {draft.id ? label('儲存變更', 'Save changes', 'Lưu thay đổi') : create}
            </button>
          </>
        }
      >
        <div className="staff-form">
          <StaffField label={label('標題', 'Title', 'Tiêu đề')} htmlFor="notice-title" required locale={locale}>
            <input
              id="notice-title"
              className="staff-input"
              value={draft.title}
              required
              maxLength={150}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </StaffField>
          <StaffField
            label={label('內容', 'Content', 'Nội dung')}
            htmlFor="notice-content"
            required
            locale={locale}
          >
            <textarea
              id="notice-content"
              className="staff-input"
              rows={6}
              required
              maxLength={5000}
              value={draft.content}
              onChange={(e) => setDraft({ ...draft, content: e.target.value })}
            />
          </StaffField>
          <label className="staff-field staff-field--inline">
            <input
              type="checkbox"
              className="staff-check"
              checked={draft.isActive}
              onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
            />
            {label('顯示在學生首頁', 'Show on student home', 'Hiện ở trang chủ học sinh')}
          </label>
          {error && (
            <p role="alert" className="staff-field__error">
              {label('沒有儲存成功，請再試一次。', 'The announcement was not saved. Try again.', 'Chưa lưu được thông báo. Hãy thử lại.')}
            </p>
          )}
        </div>
      </StaffDialog>
      <StaffDialog
        open={Boolean(removing)}
        confirm
        title={label('刪除公告？', 'Delete this announcement?', 'Xóa thông báo này?')}
        onClose={() => setRemoving(null)}
        busy={busy}
        locale={locale}
        footer={
          <>
            <button type="button" className="staff-btn" disabled={busy} onClick={() => setRemoving(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="staff-btn staff-btn--danger-solid"
              disabled={busy}
              onClick={() => removing?.id && void save(removing.id)}
            >
              {label('刪除公告', 'Delete announcement', 'Xóa thông báo')}
            </button>
          </>
        }
      >
        <p>
          {label(
            `「${removing?.title ?? ''}」刪除後，學生首頁不會再顯示這則公告，而且無法復原。`,
            `"${removing?.title ?? ''}" will no longer appear on the student home page. This cannot be undone.`,
            `"${removing?.title ?? ''}" sẽ không còn hiện trên trang chủ của học sinh. Không thể hoàn tác.`,
          )}
        </p>
      </StaffDialog>
    </section>
  );
}
