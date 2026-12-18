import { PasswordField } from '../auth/PasswordField';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PasswordRequests, Button, EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { AccountsError, accountsChangePassword, accountsMe, accountsSetLoginName } from '../../lib/accounts';
import { api, ApiError, getAccessToken } from '../../lib/api';
import { useSession } from '../../lib/session';

interface ResetRequest {
  id: string;
  requestedAt: string;
  student: { id: string; name: string; email: string; memberships: { classroom: { id: string; name: string } }[] };
}
interface Classroom {
  id: string;
  name: string;
}

export function AccountSecurityPage() {
  const { t } = useTranslation();
  const staff = useSession((state) => !!state.identity && state.identity.role !== 'STUDENT');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold text-ink">{t('security.title')}</h1>
      {staff && <LoginNameForm />}
      <ChangePasswordForm />
    </div>
  );
}

/** Staff may sign in with a name of their own besides the email. */
function LoginNameForm() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ['accounts', 'me'],
    queryFn: () => {
      const token = getAccessToken();
      if (!token) throw new Error('not signed in');
      return accountsMe(token);
    },
  });
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'status' | 'alert'; text: string } | null>(null);
  const saved = me.data?.loginName ?? '';
  const value = draft ?? saved;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const name = value.trim().toLowerCase();
    setMessage(null);
    if (name && !/^[a-z0-9][a-z0-9._]{2,29}$/.test(name)) {
      setMessage({ kind: 'alert', text: t('security.loginNameInvalid') });
      return;
    }
    setBusy(true);
    try {
      const token = getAccessToken();
      if (!token) throw new Error('not signed in');
      const result = await accountsSetLoginName(token, name || null);
      client.setQueryData(['accounts', 'me'], (old: typeof me.data) => (old ? { ...old, loginName: result.loginName } : old));
      setDraft(null);
      setMessage({ kind: 'status', text: result.loginName ? t('security.loginNameSaved', { name: result.loginName }) : t('security.loginNameCleared') });
    } catch (caught) {
      const code = caught instanceof AccountsError ? caught.code : undefined;
      setMessage({
        kind: 'alert',
        text: t(code === 'LOGIN_NAME_TAKEN' ? 'security.loginNameTaken' : code === 'INVALID_LOGIN_NAME' ? 'security.loginNameInvalid' : 'security.loginNameFailed'),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t('security.loginName')} headerVariant="band">
      {me.isPending ? <LoadingState label={t('common.loading')} /> : me.isError ? (
        <ErrorState title={t('roster.loadFailed')} retryLabel={t('roster.retry')} onRetry={() => void me.refetch()} />
      ) : (
        <form className="mx-auto flex w-full max-w-lg flex-col gap-4" onSubmit={(event) => void submit(event)}>
          <Field
            id="security-login-name" label={t('security.loginName')} hint={t('security.loginNameHelp', { email: me.data.account })}
            type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} required={false}
            value={value} onChange={(event) => { setDraft(event.target.value); setMessage(null); }}
          />
          {message && <p role={message.kind} className={message.kind === 'alert' ? 'text-sm text-danger' : 'text-sm text-ink'}>{message.text}</p>}
          <Button type="submit" disabled={busy || value.trim().toLowerCase() === saved}>
            {busy ? t('auth.submitting') : t('security.loginNameSave')}
          </Button>
        </form>
      )}
    </Panel>
  );
}

function ChangePasswordForm() {
  const { t } = useTranslation();
  const student = useSession((state) => state.user?.role === 'STUDENT');
  const minimumLength = student ? 6 : 8;
  const navigate = useNavigate();
  const signOut = useSession((state) => state.signOut);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (next !== confirmation) {
      setError(t('security.mismatch'));
      return;
    }
    if (new TextEncoder().encode(next).length > 72) {
      setError(t('security.passwordTooLong'));
      return;
    }
    setBusy(true);
    try {
      const token = getAccessToken();
      if (!token) throw new Error('not signed in');
      await accountsChangePassword(token, current, next);
      await signOut().catch(() => undefined);
      navigate('/login?changed=1', { replace: true });
    } catch (caught) {
      setError(
        t(caught instanceof AccountsError && caught.status === 403 ? 'security.wrongCurrent' : 'security.failed'),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title={t('security.changePassword')} headerVariant="band">
      <form className="mx-auto flex w-full max-w-lg flex-col gap-4" onSubmit={(event) => void submit(event)}>
        <p className="text-sm text-ink-soft">
          {t(student ? 'security.studentPasswordHelp' : 'security.passwordHelp')}
        </p>
        <PasswordField
          id="security-current"
          label={t('security.currentPassword')}
          autoComplete="current-password"
          maxLength={128}
          required
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
        <PasswordField
          id="security-next"
          label={t('security.newPassword')}
          autoComplete="new-password"
          minLength={minimumLength}
          maxLength={72}
          required
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
        <PasswordField
          id="security-confirm"
          label={t('security.confirmPassword')}
          autoComplete="new-password"
          minLength={minimumLength}
          maxLength={72}
          required
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? t('auth.submitting') : t('security.savePassword')}
        </Button>
      </form>
    </Panel>
  );
}

async function loadRequests() {
  const rows = await api.get<ResetRequest[]>('/account-security/requests');
  return rows.map((row) => ({
    id: row.id,
    name: row.student.name,
    account: row.student.email,
    classId: row.student.memberships[0]?.classroom.id,
    studentId: row.student.id,
    classes: row.student.memberships.map((m) => m.classroom.name),
    requestedAt: row.requestedAt,
  }));
}

export function StudentRequestList() {
  const { i18n } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  return (
    <PasswordRequests
      locale={i18n.resolvedLanguage ?? 'zh-TW'}
      load={loadRequests}
      manage={(room, id) =>
        navigate(
          '/teaching?section=students' +
            (room && id ? '&class=' + encodeURIComponent(room) + '&reset=' + encodeURIComponent(id) : ''),
        )
      }
      resolve={async (id, newPassword) => {
        await api.post('/account-security/requests/' + id + '/resolve', { newPassword });
        void client.invalidateQueries({ queryKey: ['staff-overview'] });
      }}
    />
  );
}

export function CreateAccountForm({ staffOnly = false }: { staffOnly?: boolean }) {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);
  const client = useQueryClient();
  const classes = useQuery({
    queryKey: ['account-classes', user?.id, user?.role],
    queryFn: () => api.get<Classroom[]>('/teaching/classes'),
  });
  const [role, setRole] = useState<'TEACHER' | 'STUDENT'>(user?.role === 'ADMIN' ? 'TEACHER' : 'STUDENT');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [classId, setClassId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setDone(false);
    if (role === 'STUDENT' && password !== confirmation) {
      setError(t('security.mismatch'));
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setError(t('security.passwordTooLong'));
      return;
    }
    setBusy(true);
    try {
      await api.post('/account-security/accounts', {
        email: email.trim(),
        name: name.trim(),
        role,
        ...(role === 'STUDENT' ? { classId, password } : { password }),
      });
      setEmail('');
      setName('');
      setPassword('');
      setConfirmation('');
      setDone(true);
      void client.invalidateQueries({ queryKey: ['directory'] });
      await client.invalidateQueries({ queryKey: ['classes'] });
    } catch (caught) {
      setError(
        t(caught instanceof ApiError && caught.status === 409 ? 'security.accountExists' : 'security.failed'),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title={t('security.createAccount')} headerVariant="band">
      <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
        {!staffOnly && <p className="text-sm text-ink-soft">{t('security.createHelp')}</p>}
        {!staffOnly && user?.role === 'ADMIN' && (
          <label className="flex flex-col gap-2">
            <span>{t('security.kind')}</span>
            <select
              id="new-account-role"
              className="min-h-11 rounded-md border border-line bg-white px-3 text-ink"
              value={role}
              disabled={busy}
              onChange={(event) => {
                setRole(event.target.value as typeof role);
                setDone(false);
                setPassword('');
                setConfirmation('');
              }}
            >
              <option value="STUDENT">{t('security.student')}</option>
              <option value="TEACHER">{t('security.teacher')}</option>
            </select>
          </label>
        )}
        <Field
          id="new-account-email"
          label={t(role === 'STUDENT' ? 'auth.account' : 'auth.email')}
          type={role === 'STUDENT' ? 'text' : 'email'}
          autoComplete="off"
          maxLength={254}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Field
          id="new-account-name"
          label={t('auth.name')}
          maxLength={80}
          autoComplete="off"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {role === 'TEACHER' ? (
          <PasswordField
            id="new-account-password"
            label={t('security.initialPassword')}
            autoComplete="new-password"
            minLength={8}
            maxLength={72}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        ) : (
          <>
            <PasswordField
              id="new-student-password"
              required
              label={t('security.studentInitialPassword')}
              autoComplete="new-password"
              minLength={6}
              maxLength={72}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <PasswordField
              id="new-student-confirm"
              label={t('security.confirmPassword')}
              autoComplete="new-password"
              minLength={6}
              maxLength={72}
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
            {classes.isPending && <LoadingState label={t('common.loading')} />}
            {classes.isError && (
              <ErrorState
                title={t('common.error')}
                retryLabel={t('common.retry')}
                onRetry={() => void classes.refetch()}
              />
            )}
            {classes.data?.length === 0 && <EmptyState title={t('security.noClasses')} />}
            <label className="flex flex-col gap-2">
              <span>{t('security.class')}</span>
              <select
                id="new-account-class"
                className="min-h-11 rounded-md border border-line bg-white px-3 text-ink"
                required
                value={classId}
                disabled={busy || classes.isPending || classes.isError || classes.data?.length === 0}
                onChange={(event) => setClassId(event.target.value)}
              >
                <option value="">{t('security.chooseClass')}</option>
                {classes.data?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="text-sm text-ink">
            {t('security.created')}
          </p>
        )}
        <Button
          type="submit"
          disabled={busy || (role === 'STUDENT' && (!classId || classes.isPending || classes.isError))}
        >
          {busy ? t('auth.submitting') : t('security.createAccount')}
        </Button>
      </form>
    </Panel>
  );
}
