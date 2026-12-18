import { useEffect, useRef, useState } from 'react';

import { DEFAULT_STUDENT_PASSWORD } from './StudentPasswords.js';

type ResetRow = {
  id: string;
  name: string;
  account: string;
  classes: string[];
  classId?: string;
  studentId?: string;
  requestedAt: string;
};
type Props = {
  locale: string;
  load: () => Promise<ResetRow[]>;
  resolve: (id: string, newPassword: string) => Promise<unknown>;
  title?: string;
  manage?: (room?: string, student?: string) => void;
};

export function PasswordRequests({ locale, load, resolve, title, manage }: Props) {
  const t = (zh: string, en: string, vi: string) => (locale === 'vi' ? vi : locale === 'en' ? en : zh);
  const [rows, setRows] = useState<ResetRow[]>([]);
  const [target, setTarget] = useState<ResetRow>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);
  const [version, refresh] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const reset = t('重設密碼', 'Reset password', 'Đặt lại mật khẩu');
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load()
      .then(
        (items) => {
          if (!cancelled) setRows(items);
        },
        () => {
          if (!cancelled) setError(true);
        },
      )
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load, version]);
  useEffect(() => {
    if (target) dialog.current?.showModal();
    else {
      dialog.current?.close();
    }
  }, [target]);
  async function submit() {
    if (!target || saving) return;
    setSaving(true);
    setError(false);
    setDone(false);
    try {
      await resolve(target.id, DEFAULT_STUDENT_PASSWORD);
      setRows((old) => old.filter((r) => r.id !== target.id));
      setDone(true);
    } catch {
      setError(true);
      refresh((n) => n + 1);
    } finally {
      setTarget(undefined);
      setSaving(false);
    }
  }
  const refreshButton = (
    <button
      onClick={() => {
        setError(false);
        setDone(false);
        refresh((n) => n + 1);
      }}
      disabled={loading || saving}
    >
      {t('重新整理', 'Refresh', 'Làm mới')}
    </button>
  );

  return (
    <>
      {title && (
        <div className="student-manager">
          <div className="sm-tools" style={{ justifyContent: 'space-between' }}>
            <h1 style={{ margin: 0, fontSize: 24, lineHeight: '32px', fontWeight: 700 }}>{title}</h1>
            {refreshButton}
          </div>
        </div>
      )}
      <section className="student-manager password-requests">
        {!title && (
          <>
            <div className="sm-tools">
              {refreshButton}
              {manage && <button onClick={() => manage()}>{t('前往學生管理', 'Manage students', 'Quản lý học sinh')}</button>}
            </div>
            <p>
              {t(
                '請先確認學生身分，再重設密碼。',
                'Verify the student’s identity before resetting the password.',
                'Xác minh danh tính học sinh trước khi đặt lại mật khẩu.',
              )}
            </p>
          </>
        )}
        {error && (
          <p role="alert">
            {t(
              '無法取得或處理申請，請重新整理。',
              'Could not load or process requests. Refresh to retry.',
              'Không thể xử lý yêu cầu. Hãy làm mới.',
            )}
          </p>
        )}
        {done && (
          <p role="status">
            {t(
              `已重設為 ${DEFAULT_STUDENT_PASSWORD}。請通知學生，下次登入時系統會要求他換成自己的密碼。`,
              `Password reset to ${DEFAULT_STUDENT_PASSWORD}. Tell the student. At the next sign-in they are asked to choose their own.`,
              `Đã đặt lại thành ${DEFAULT_STUDENT_PASSWORD}. Hãy báo cho học sinh. Ở lần đăng nhập tiếp theo, học sinh được yêu cầu đặt mật khẩu riêng.`,
            )}
          </p>
        )}
        {loading ? (
          <p role="status">{t('載入中…', 'Loading…', 'Đang tải…')}</p>
        ) : !rows.length && !error ? (
          <p className="requests-empty">{t('目前沒有待處理的密碼重設申請。', 'No pending requests.', 'Không có yêu cầu đang chờ.')}</p>
        ) : (
          <ul>
            {rows.map((row) => (
              <li key={row.id} className="sm-request">
                <div>
                  <strong>
                    {row.name} ({row.account})
                  </strong>
                  <p>{row.classes.join('、')}</p>
                  <time dateTime={row.requestedAt}>{new Date(row.requestedAt).toLocaleString(locale)}</time>
                </div>
                <div className="sm-tools">
                  <button disabled={saving} onClick={() => setTarget(row)}>
                    {reset}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <dialog
          aria-label={reset}
          ref={dialog}
          onCancel={(e) => {
            e.preventDefault();
            if (!saving) setTarget(undefined);
          }}
        >
          {target && (
            <>
              <h2>
                {reset} · {target.name} ({target.account})
              </h2>
              <p>
                {t(
                  `密碼將重設為 ${DEFAULT_STUDENT_PASSWORD}，此學生的舊登入將立即失效。下次登入時，系統會要求他換成自己的密碼。`,
                  `Reset the password to ${DEFAULT_STUDENT_PASSWORD} and end all active sessions. At the next sign-in the student is asked to choose their own.`,
                  `Đặt lại mật khẩu thành ${DEFAULT_STUDENT_PASSWORD} và kết thúc các phiên đăng nhập của học sinh. Ở lần đăng nhập tiếp theo, học sinh được yêu cầu đặt mật khẩu riêng.`,
                )}
              </p>
              <div className="sm-tools">
                <button disabled={saving} onClick={() => setTarget(undefined)}>
                  {t('取消', 'Cancel', 'Hủy')}
                </button>
                <button disabled={saving} className="sm-primary" onClick={() => void submit()}>
                  {reset}
                </button>
              </div>
            </>
          )}
        </dialog>
      </section>
    </>
  );
}
