import { useEffect, useState } from 'react';
export type DirectoryStudent = {
  id: string;
  name: string;
  account: string;
  schoolName?: string;
  classes: { id: string; name: string }[];
};
export type DirectoryPage = { items: DirectoryStudent[]; total: number };
export function StudentDirectory({
  locale,
  initial = '',
  load,
  choose,
  speaking,
}: {
  locale: string;
  initial?: string;
  speaking?: boolean;
  load: (q: string, page: number) => Promise<DirectoryPage>;
  choose: (room: string, id: string) => void;
}) {
  const [q, setQ] = useState(initial);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<DirectoryPage>();
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const t = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  useEffect(() => {
    let live = true;
    setRows(undefined);
    setFailed(false);
    const timer = setTimeout(
      () => {
        load(q.trim(), page).then(
          (result) => {
            if (live) setRows(result);
          },
          () => {
            if (live) setFailed(true);
          },
        );
      },
      q ? 180 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [load, page, q, retry]);
  return (
    <div className="student-manager">
      <label>
        {t('跨班搜尋學生', 'Find students across classes', 'Tìm học sinh trong các lớp')}
        <input
          type="search"
          maxLength={254}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
            setRows(undefined);
          }}
          placeholder={
            (speaking ? 'Email' : t('學號', 'Student ID', 'Mã học sinh')) +
            ' / ' +
            t('姓名 / 校名', 'Name / School', 'Tên / Trường')
          }
        />
      </label>
      {failed ? (
        <div role="alert">
          {t('無法取得學生名單', 'Student list unavailable', 'Không thể tải danh sách')}{' '}
          <button onClick={() => setRetry(retry + 1)}>{t('重試', 'Retry', 'Thử lại')}</button>
        </div>
      ) : !rows ? (
        <p role="status">{t('載入中…', 'Loading…', 'Đang tải…')}</p>
      ) : (
        <>
          <p role="status">
            {rows.total
              ? t('符合的學生', 'Students', 'Học sinh') + ' · ' + rows.total
              : t('沒有符合的學生', 'No students found', 'Không tìm thấy học sinh')}
          </p>
          <ul className="staff-list">
            {rows.items.map((s) => (
              <li key={s.id}>
                <div id={'directory-student-' + s.id} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <strong>{s.name}</strong>
                  <small>
                    {s.account} · {s.schoolName}
                  </small>
                  {s.classes.length === 1 && <small>{t('班級', 'Class', 'Lớp')} · {s.classes[0]!.name}</small>}
                </div>
                <div className="sm-tools">
                  {s.classes.length === 0 ? (
                    t('尚未分班', 'Unassigned', 'Chưa có lớp')
                  ) : s.classes.length === 1 ? (
                    <button aria-describedby={'directory-student-' + s.id} onClick={() => choose(s.classes[0]!.id, s.id)}>
                      {t('查看學生', 'View student', 'Xem học sinh')}
                    </button>
                  ) : (
                    <details className="staff-fold">
                      <summary>
                        {t('選擇班級', 'Choose class', 'Chọn lớp')} ({s.classes.length})
                      </summary>
                      <div className="staff-memberships">
                        {s.classes.map((c) => (
                          <div key={c.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span id={'directory-class-' + s.id + '-' + c.id} style={{ overflowWrap: 'anywhere' }}>{c.name}</span>
                            <button aria-describedby={'directory-student-' + s.id + ' directory-class-' + s.id + '-' + c.id}
                              onClick={() => choose(c.id, s.id)}>
                              {t('查看學生', 'View student', 'Xem học sinh')}
                            </button>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {rows.total > 20 && (
            <div className="sm-tools">
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                {t('上一頁', 'Previous', 'Trước')}
              </button>
              {page} / {Math.ceil(rows.total / 20)}
              <button disabled={page * 20 >= rows.total} onClick={() => setPage(page + 1)}>
                {t('下一頁', 'Next', 'Tiếp')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
