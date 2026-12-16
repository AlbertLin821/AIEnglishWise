import { useEffect, useRef, useState } from 'react';

import { StudentPasswordFields, validPassword } from './StudentPasswords.js';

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
  manage: (room?: string, student?: string) => void;
};

export function PasswordRequests({ locale, load, resolve, manage }: Props) {
  const t = (zh: string, en: string, vi: string) => (locale === 'vi' ? vi : locale === 'en' ? en : zh);
  const [rows, setRows] = useState<ResetRow[]>([]);
  const [target, setTarget] = useState<ResetRow>();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const valid = validPassword(password, confirm);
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
      setPassword('');
      setConfirm('');
    }
  }, [target]);
  async function submit() {
    if (!target || saving || !valid) return;
    setSaving(true);
    setError(false);
    setDone(false);
    try {
      await resolve(target.id, password);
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
  return (
    <section className="student-manager password-requests">
      <div className="sm-tools">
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
        <button onClick={() => manage()}>{t('前往學生管理', 'Manage students', 'Quản lý học sinh')}</button>
      </div>
      <p>
        {t(
          '確認申請人身分後，設定個別新密碼並私下交給本人。',
          'Verify the student’s identity, set an individual password and give it to them privately.',
          'Xác minh danh tính học sinh, đặt mật khẩu riêng và gửi trực tiếp cho học sinh.',
        )}
      </p>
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
            '已重設密碼，請通知學生登入後修改密碼。',
            'Password reset. Ask the student to change it after signing in.',
            'Đã đặt lại mật khẩu. Hãy đổi mật khẩu sau khi đăng nhập.',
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
                '重設後，此學生的舊登入將立即失效。',
                'Resetting the password ends the student’s current sessions.',
                'Đặt lại mật khẩu sẽ kết thúc các phiên đăng nhập của học sinh.',
              )}
            </p>
            <fieldset disabled={saving}>
              <StudentPasswordFields locale={locale} password={password} confirm={confirm}
                setPassword={setPassword} setConfirm={setConfirm} />
            </fieldset>
            <div className="sm-tools">
              <button disabled={saving} onClick={() => setTarget(undefined)}>
                {t('取消', 'Cancel', 'Hủy')}
              </button>
              <button disabled={saving || !valid} className="sm-primary" onClick={() => void submit()}>
                {reset}
              </button>
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
