import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../../components/Layout';
import PasswordInput from '../../components/PasswordInput';
import { changeAccountPassword, clearWritingSession, requestStudentPasswordReset } from '../../accountsSession';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';
import { accountSecurityMessages } from '../../i18n/accountSecurity';

export default function StudentPassword({ change = false }: { change?: boolean }) {
  const { locale, t } = useStudentLocale();
  const copy = accountSecurityMessages[locale];
  const navigate = useNavigate();
  const [studentId, setStudentId] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (change && !localStorage.getItem('studentToken') && !done) navigate('/student/login', { replace: true });
  }, [change, done, navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (change && next !== confirmation) { setError(copy.mismatch); return; }
    if (change && new TextEncoder().encode(next).length > 72) { setError(copy.tooLong); return; }
    setBusy(true);
    try {
      if (change) {
        await changeAccountPassword(localStorage.getItem('studentToken') ?? '', current, next);
        clearWritingSession();
      } else {
        await requestStudentPasswordReset(studentId.trim());
      }
      setDone(true);
      setCurrent(''); setNext(''); setConfirmation('');
    } catch (caught: unknown) {
      const status = (caught as { status?: number }).status;
      const message = (caught as { message?: string }).message;
      setError(status && status < 500 && status !== 401 && message ? message : copy.error);
    } finally { setBusy(false); }
  }

  return <Layout><div className="flex justify-center"><section className="card modal-card modal-card--md" aria-labelledby="password-page-title">
    <h1 id="password-page-title" className="mb-md">{change ? copy.changeTitle : copy.forgotTitle}</h1>
    <p className="text-secondary mb-lg">{change ? copy.changeHelp : copy.forgotHelp}</p>
    {done ? <div className="alert alert-success mb-lg" role="status">{change ? copy.changed : copy.requested}</div> :
      <form onSubmit={submit} aria-busy={busy}>
        {change ? <>
          <div className="form-group"><label className="form-label" htmlFor="current-password">{copy.current}</label>
            <PasswordInput id="current-password" value={current} onChange={event => setCurrent(event.target.value)} required autoComplete="current-password" maxLength={128} /></div>
          <div className="form-group"><label className="form-label" htmlFor="new-password">{copy.next}</label>
            <PasswordInput id="new-password" value={next} onChange={event => setNext(event.target.value)} required autoComplete="new-password" minLength={6} maxLength={72} aria-describedby="password-rule" />
            <p id="password-rule" className="text-sm text-secondary mt-xs">{copy.rule}</p></div>
          <div className="form-group"><label className="form-label" htmlFor="confirm-password">{copy.confirm}</label>
            <PasswordInput id="confirm-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} required autoComplete="new-password" minLength={6} maxLength={72} /></div>
        </> : <div className="form-group"><label className="form-label" htmlFor="reset-student-id">{t('login.label')}</label>
          <input id="reset-student-id" className="form-input" value={studentId} onChange={event => setStudentId(event.target.value)} required maxLength={64} autoComplete="username" /></div>}
        {error && <p className="alert alert-danger mb-md" role="alert">{error}</p>}
        <button className="btn btn-primary w-full" type="submit" disabled={busy}>{busy ? copy.working : change ? copy.change : copy.request}</button>
      </form>}
    {!change && <p className="mt-md"><Link className="recovery-link" to="/teacher/forgot-password">{copy.staffRecovery}</Link></p>}
    <p className="mt-md"><Link className="recovery-link" to={change && !done ? '/student/exams' : '/student/login'}>{change && !done ? copy.exams : copy.login}</Link></p>
  </section></div></Layout>;
}
