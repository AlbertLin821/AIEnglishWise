type Notice = { id?: string | number; title: string; content: string; isActive: boolean };
export function StaffNotices<T extends Notice>({
  items,
  locale,
  busy,
  edit,
  remove,
}: {
  items: T[];
  locale: string;
  busy: boolean;
  edit: (row: T) => void;
  remove: (row: T) => void;
}) {
  const t = (zh: string, en: string, vi: string) => (locale === 'vi' ? vi : locale === 'en' ? en : zh);
  return (
    <ul className="staff-list staff-notices">
      {items.map((row) => (
        <li key={row.id}>
          <div>
            <h2>{row.title}</h2>
            <small>
              {row.isActive
                ? t('顯示於學生首頁', 'Visible to students', 'Hiển thị cho học sinh')
                : t('已停用', 'Inactive', 'Đã ẩn')}
            </small>
            <p>{row.content}</p>
          </div>
          <div className="staff-actions">
            <button type="button" disabled={busy} onClick={() => edit(row)}>
              {t('編輯', 'Edit', 'Chỉnh sửa')}
            </button>
            <button type="button" disabled={busy} onClick={() => remove(row)}>
              {t('刪除公告', 'Delete announcement', 'Xóa thông báo')}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
