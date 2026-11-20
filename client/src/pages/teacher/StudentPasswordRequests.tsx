import { useCallback, useEffect, useState } from 'react';
import { authApi } from '../../api';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { accountSecurityMessages } from '../../i18n/accountSecurity';
import { useConfirm } from '../../components/ConfirmProvider';
import '../../styles/account-security.css';

type ResetRequest = { id: number; requestedAt: string; student: { studentId: string; name: string; classes: { class: { id: number; name: string } }[] } };

export default function StudentPasswordRequests() {
  const { locale } = useTeacherLocale();
  const copy = accountSecurityMessages[locale];
  const confirm = useConfirm();
  const [rows, setRows] = useState<ResetRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setRows((await authApi.getStudentResetRequests()).data); }
    catch { setError(copy.listError); }
    finally { setLoading(false); }
  }, [copy.listError]);
  useEffect(() => { void load(); }, [load]);

  async function reset(row: ResetRequest) {
    if (busy) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      if (!(await confirm({ message: copy.confirmReset.replace('{{name}}', `${row.student.name} (${row.student.studentId})`), confirmLabel: copy.reset, cancelLabel: locale === 'en' ? 'Cancel' : '取消' }))) return;
      await authApi.resolveStudentResetRequest(row.id);
      setRows(current => current.filter(item => item.id !== row.id));
      setSuccess(copy.resetDone);
    } catch (caught: unknown) {
      const message = (caught as { response?: { data?: { message?: string } } }).response?.data?.message;
      await load();
      setError(message || copy.error);
    } finally { setBusy(false); }
  }

  return <section className="card" aria-labelledby="reset-requests-title">
    <div className="flex justify-between items-center gap-md mb-md flex-wrap">
      <h1 id="reset-requests-title">{copy.requestsTitle}</h1>
      <button type="button" className="btn btn-secondary" disabled={loading || busy} onClick={() => { void load(); }}>{copy.refresh}</button>
    </div>
    <p className="text-secondary mb-lg">{copy.requestsHelp}</p>
    {error && <p className="alert alert-danger mb-md" role="alert">{error}</p>}
    {success && <p className="alert alert-success mb-md" role="status">{success}</p>}
    {loading ? <p role="status">{copy.working}</p> : error && !rows.length ? null : !rows.length ? <p>{copy.empty}</p> :
      <ul className="password-reset-list" aria-label={copy.requestsTitle}>{rows.map(row => <li key={row.id} className="password-reset-request">
        <div><h2>{row.student.name}</h2><p className="text-sm text-secondary">{row.student.studentId}</p>
          <dl><div><dt>{copy.classes}</dt><dd>{row.student.classes.map(item => item.class.name).join('、')}</dd></div>
            <div><dt>{copy.requestedAt}</dt><dd><time dateTime={row.requestedAt}>{new Date(row.requestedAt).toLocaleString(locale)}</time></dd></div></dl>
        </div>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { void reset(row); }}>{copy.reset}</button>
      </li>)}</ul>}
  </section>;
}
