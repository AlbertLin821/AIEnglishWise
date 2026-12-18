import { PasswordField } from './PasswordField';
import { useState, type FormEvent } from 'react';
import { Link,useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Field } from '@speakingwise/ui';
import { AccountsError, accountsForgot, accountsReset, requestStudentPassword } from '../../lib/accounts';
import { PublicAuthLayout } from './PublicAuthLayout';

export function PasswordRecoveryPage() {
  const { t } = useTranslation();
  const [params]=useSearchParams();
  const [kind, setKind] = useState(()=>params.get('kind')==='staff'?'staff':'student');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent, verify = false) {
    event.preventDefault(); if (busy) return; setError('');
    if (verify && password !== confirmation) { setError(t('security.mismatch')); return; }
    if (verify && new TextEncoder().encode(password).length > 72) { setError(t('security.passwordTooLong')); return; }
    setBusy(true);
    try {
      if (verify) { await accountsReset(email.trim().toLowerCase(), code, password); setDone(true); setPassword(''); setConfirmation(''); }
      else { if (kind === 'student') await requestStudentPassword(email.trim()); else await accountsForgot(email.trim().toLowerCase()); setSent(true); }
    } catch (caught) { setError(t(caught instanceof AccountsError && caught.status === 400 ? (verify ? 'security.invalidCode' : 'security.mailUnavailable') : 'security.failed')); }
    finally { setBusy(false); }
  }
  return <PublicAuthLayout><h1 className="text-2xl font-semibold text-ink">{t('security.recovery')}</h1>
    {done ? <p role="status" className="mt-4 text-ink">{t('security.passwordChanged')}</p> : <>
      <form className="mt-6 flex flex-col gap-4" onSubmit={event => void submit(event)}>
        <label className="flex flex-col gap-2"><span className="text-sm font-medium">{t('security.kind')}</span>
          <select id="recovery-kind" value={kind} disabled={busy} onChange={event => { setKind(event.target.value); setSent(false); setError(''); setCode(''); setPassword(''); setConfirmation(''); }} className="min-h-11 rounded-md border border-line bg-white px-3 text-ink">
            <option value="student">{t('security.student')}</option><option value="staff">{t('security.staff')}</option>
          </select></label>
        <Field id="recovery-email" label={t(kind === 'student' ? 'auth.account' : 'auth.email')} type={kind === 'student' ? 'text' : 'email'} autoComplete="username" disabled={busy} required maxLength={254} value={email} onChange={event => { setEmail(event.target.value); setSent(false); setCode(''); setPassword(''); setConfirmation(''); }} />
        <Button type="submit" disabled={busy}>{busy ? t('auth.submitting') : t(kind === 'student' ? 'security.request' : 'security.sendCode')}</Button>
      </form>
      {sent && <p role="status" className="mt-4 text-sm text-ink-soft">{t(kind === 'student' ? 'security.studentSent' : 'security.codeSent')}</p>}
      {sent && kind === 'staff' && <form className="mt-6 flex flex-col gap-4" onSubmit={event => void submit(event, true)}>
        <Field id="recovery-code" label={t('security.code')} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} disabled={busy} required value={code} onChange={event => setCode(event.target.value)} />
        <PasswordField id="recovery-password" label={t('security.newPassword')} autoComplete="new-password" minLength={8} maxLength={72} disabled={busy} required value={password} onChange={event => setPassword(event.target.value)} />
        <PasswordField id="recovery-confirm" label={t('security.confirmPassword')} autoComplete="new-password" minLength={8} maxLength={72} disabled={busy} required value={confirmation} onChange={event => setConfirmation(event.target.value)} />
        <Button type="submit" disabled={busy}>{busy ? t('auth.submitting') : t('security.savePassword')}</Button>
      </form>}
    </>}
    {error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
    <p className="mt-6"><Link to="/login" className="text-brand underline">{t('security.backLogin')}</Link></p>
  </PublicAuthLayout>;
}
