import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { api, ApiError } from '../../lib/api';
import { useSession } from '../../lib/session';
import { RecordingReviewPanel } from './RecordingReviewPanel';

interface ResetRequest { id: string; requestedAt: string; student: { name: string; email: string; memberships: { classroom: { id: string; name: string } }[] } }
interface Classroom { id: string; name: string }

export function AccountSecurityPage() {
  const { t } = useTranslation();
  const role = useSession(state => state.user?.role);
  const staff = role === 'TEACHER' || role === 'ADMIN';
  return <div className="flex flex-col gap-6">
    <h1 className="text-2xl font-semibold text-ink">{t('security.title')}</h1>
    {staff ? <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <div className="flex min-w-0 flex-col gap-6"><StudentRequestList /><RecordingReviewPanel /><CreateAccountForm /></div>
      <ChangePasswordForm />
    </div> : <div className="w-full max-w-xl"><ChangePasswordForm /></div>}
  </div>;
}

function ChangePasswordForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signOut = useSession(state => state.signOut);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return; setError('');
    if (next !== confirmation) { setError(t('security.mismatch')); return; }
    if (new TextEncoder().encode(next).length > 72) { setError(t('security.passwordTooLong')); return; }
    setBusy(true);
    try {
      await api.post('/account-security/change-password', { currentPassword: current, newPassword: next });
      await signOut().catch(() => undefined);
      navigate('/login?changed=1', { replace: true });
    } catch (caught) { setError(t(caught instanceof ApiError && caught.status === 403 ? 'security.wrongCurrent' : 'security.failed')); }
    finally { setBusy(false); }
  }
  return <Panel title={t('security.savePassword')} headerVariant="band"><form className="flex max-w-md flex-col gap-4" onSubmit={event => void submit(event)}>
    <p className="text-sm text-ink-soft">{t('security.passwordHelp')}</p>
    <Field id="security-current" label={t('security.currentPassword')} type="password" autoComplete="current-password" maxLength={128} required value={current} onChange={event => setCurrent(event.target.value)} />
    <Field id="security-next" label={t('security.newPassword')} type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={next} onChange={event => setNext(event.target.value)} />
    <Field id="security-confirm" label={t('security.confirmPassword')} type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={confirmation} onChange={event => setConfirmation(event.target.value)} />
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <Button type="submit" disabled={busy}>{busy ? t('auth.submitting') : t('security.savePassword')}</Button>
  </form></Panel>;
}

function StudentRequestList() {
  const { t } = useTranslation();
  const user = useSession(state => state.user);
  const query = useQuery({ queryKey: ['password-requests', user?.id, user?.role], queryFn: () => api.get<ResetRequest[]>('/account-security/requests') });
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  async function resolve(id: string) {
    if (busy) return; setBusy(true); setError(''); setDone(false);
    try { await api.post(`/account-security/requests/${id}/resolve`); setSelected(''); setDone(true); await query.refetch(); }
    catch (caught) { setError(t(caught instanceof ApiError && caught.status === 409 ? 'security.alreadyHandled' : 'security.failed')); await query.refetch(); }
    finally { setBusy(false); }
  }
  return <Panel title={t('security.requests')} headerVariant="band">
    <p className="mb-4 text-sm text-ink-soft">{t('security.defaultHelp')}</p>
    <Button variant="outline" disabled={busy || query.isFetching} onClick={() => void query.refetch()}>{t('security.refresh')}</Button>
    {query.isPending && <LoadingState label={t('common.loading')} />}
    {query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    {done && <p role="status" className="mt-4 text-sm text-ink">{t('security.resolved')}</p>}
    {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
    {query.data?.length === 0 && <EmptyState title={t('common.empty')} />}
    <ul className="divide-y divide-line">{query.data?.map(row => <li key={row.id} className="flex flex-col gap-3 py-4">
      <div><h2 className="font-semibold">{row.student.name}</h2><p className="break-all text-sm text-ink-soft">{row.student.email}</p>
        <p className="break-words text-sm text-ink-soft">{row.student.memberships.map(item => item.classroom.name).join('、')}</p><time className="text-sm text-ink-soft" dateTime={row.requestedAt}>{new Date(row.requestedAt).toLocaleString()}</time></div>
      {selected !== row.id ? <div><Button variant="outline" disabled={busy} onClick={() => { setSelected(row.id); setError(''); setDone(false); }}>{t('security.resolve')}</Button></div> :
        <div className="flex flex-col gap-3"><p>{t('security.confirmReset', { name: row.student.name })}</p><div className="flex flex-wrap gap-3">
          <Button disabled={busy} onClick={() => void resolve(row.id)}>{busy ? t('auth.submitting') : t('security.resolve')}</Button>
          <Button variant="outline" disabled={busy} onClick={() => setSelected('')}>{t('common.cancel')}</Button>
        </div></div>}
    </li>)}</ul>
  </Panel>;
}

function CreateAccountForm() {
  const { t } = useTranslation();
  const user = useSession(state => state.user);
  const client = useQueryClient();
  const classes = useQuery({ queryKey: ['account-classes', user?.id, user?.role], queryFn: () => api.get<Classroom[]>('/teaching/classes') });
  const [role, setRole] = useState<'TEACHER' | 'STUDENT'>('STUDENT');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [classId, setClassId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return; setError(''); setDone(false);
    if (role === 'TEACHER' && new TextEncoder().encode(password).length > 72) { setError(t('security.passwordTooLong')); return; }
    setBusy(true);
    try {
      await api.post('/account-security/accounts', { email: email.trim().toLowerCase(), name: name.trim(), role, ...(role === 'STUDENT' ? { classId } : { password }) });
      setEmail(''); setName(''); setPassword(''); setDone(true);
      await client.invalidateQueries({ queryKey: ['classes'] });
    } catch (caught) { setError(t(caught instanceof ApiError && caught.status === 409 ? 'security.accountExists' : 'security.failed')); }
    finally { setBusy(false); }
  }
  return <Panel title={t('security.createAccount')} headerVariant="band"><form className="flex flex-col gap-4" onSubmit={event => void submit(event)}>
    <p className="text-sm text-ink-soft">{t('security.createHelp')}</p>
    {user?.role === 'ADMIN' && <label className="flex flex-col gap-2"><span>{t('security.kind')}</span><select id="new-account-role" className="min-h-11 rounded-md border border-line bg-white px-3 text-ink" value={role} disabled={busy} onChange={event => { setRole(event.target.value as typeof role); setDone(false); setPassword(''); }}>
      <option value="STUDENT">{t('security.student')}</option><option value="TEACHER">{t('security.teacher')}</option>
    </select></label>}
    <Field id="new-account-email" label={t('auth.email')} type="email" autoComplete="off" maxLength={254} required value={email} onChange={event => setEmail(event.target.value)} />
    <Field id="new-account-name" label={t('auth.name')} maxLength={80} autoComplete="off" required value={name} onChange={event => setName(event.target.value)} />
    {role === 'TEACHER' ? <Field id="new-account-password" label={t('security.initialPassword')} type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={password} onChange={event => setPassword(event.target.value)} /> : <>
      {classes.isPending && <LoadingState label={t('common.loading')} />}
      {classes.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void classes.refetch()} />}
      {classes.data?.length === 0 && <EmptyState title={t('security.noClasses')} />}
      <label className="flex flex-col gap-2"><span>{t('security.class')}</span><select id="new-account-class" className="min-h-11 rounded-md border border-line bg-white px-3 text-ink" required value={classId} disabled={busy || classes.isPending || classes.isError || classes.data?.length === 0} onChange={event => setClassId(event.target.value)}>
        <option value="">{t('security.chooseClass')}</option>{classes.data?.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
    </>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {done && <p role="status" className="text-sm text-ink">{t('security.created')}</p>}
    <Button type="submit" disabled={busy || (role === 'STUDENT' && (!classId || classes.isPending || classes.isError))}>{busy ? t('auth.submitting') : t('security.createAccount')}</Button>
  </form></Panel>;
}
