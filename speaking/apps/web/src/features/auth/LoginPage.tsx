import { PasswordField } from './PasswordField';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Field, FormLayout } from '@speakingwise/ui';
import { establishWritingSession, needsNewPassword, resolvePlatformLanding, writingLanding } from '../../lib/accounts';
import { ApiError, getAccessToken } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { useSession } from '../../lib/session';
import { NewPasswordForm } from './NewPasswordForm';
import { PublicAuthLayout } from './PublicAuthLayout';

const helpLink = 'inline-flex min-h-11 min-w-11 items-center rounded-md px-2 text-base font-medium text-brand underline underline-offset-4 hover:bg-brand-lighter decoration-1';

function isUnauthorized(caught: unknown) {
  return (caught instanceof ApiError || (caught instanceof Error && caught.name === 'AccountsError'))
    && (caught as { status?: number }).status === 401;
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const locale = useLocale(state => state.locale);
  const status = useSession(state => state.status);
  const confirmed = useSession(state => state.confirmed);
  const identity = useSession(state => state.identity);
  const signIn = useSession(state => state.signIn);
  const signOut = useSession(state => state.signOut);
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<'auth.failed' | 'common.error' | 'auth.noPlatform' | null>(null);
  const [showValidation, setShowValidation] = useState(false);
  const accountRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const landing = useRef(false);
  const params = new URLSearchParams(location.search);
  const requested = params.get('platform');
  const next = params.get('next');
  const accountError = account.trim() ? undefined : t('auth.enterAccount');
  const passwordError = password ? undefined : t('auth.enterPassword');
  const [submitting, setSubmitting] = useState(false);
  // Set when the password was right but is still the default: the visitor chooses a new one before getting in.
  const [replacing, setReplacing] = useState<{ account: string; current: string } | null>(null);

  // One landing path for a fresh sign in and for a visitor who already has a session.
  useEffect(() => {
    // A session remembered from the last visit is not acted on until the account center confirms it.
    if (status !== 'authenticated' || !confirmed || !identity || landing.current) return;
    landing.current = true;
    const target = resolvePlatformLanding(identity.platforms, requested, identity.historyPlatforms);
    if (!target.platform) {
      setError('auth.noPlatform');
      void signOut().catch(() => undefined).finally(() => { landing.current = false; });
      return;
    }
    if (target.platform === 'writing') {
      const token = getAccessToken();
      if (!token) { landing.current = false; setError('common.error'); return; }
      void establishWritingSession(token)
        .then(role => window.location.assign(writingLanding(role, next)))
        .catch(() => { landing.current = false; setError('common.error'); });
      return;
    }
    const from = (location.state as { from?: string } | null)?.from;
    const staff = identity.role !== 'STUDENT';
    const safePath = from?.startsWith('/') && !from.startsWith('//') && !from.includes('\\');
    // Staff pages: a student who signs in after a teacher on the same computer goes to the student home instead.
    const restricted = /^\/(?:teaching|roster)(?:[/?#]|$)/.test(from ?? '');
    const authPage = /^\/(?:login|register|forgot-password|reset-password)(?:[/?#]|$)/.test(from ?? '');
    navigate(safePath && !authPage && (!restricted || staff) ? from! : staff ? '/teaching' : '/', {
      replace: true,
      state: target.notice ? { notice: target.notice } : null,
    });
  }, [status, confirmed, identity, requested, next, location.state, navigate, signOut]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setShowValidation(true);
    if (accountError || passwordError) {
      (accountError ? accountRef : passwordRef).current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      await signIn(account.trim(), password);
    } catch (caught) {
      if (needsNewPassword(caught)) setReplacing({ account: account.trim(), current: password });
      else setError(isUnauthorized(caught) ? 'auth.failed' : 'common.error');
    }
    finally { setSubmitting(false); }
  }
  if (replacing) {
    return <PublicAuthLayout section={requested === 'writing' ? 'Writing' : 'Speaking'}>
      <NewPasswordForm
        account={replacing.account} current={replacing.current}
        onRejected={() => { setReplacing(null); setPassword(''); setError('auth.failed'); }}
        onCancel={() => { setReplacing(null); setPassword(''); }}
      />
    </PublicAuthLayout>;
  }
  return <PublicAuthLayout section={requested === 'writing' ? 'Writing' : 'Speaking'}>
    <h1 className="min-w-0 wrap-anywhere text-2xl leading-tight font-semibold text-ink sm:text-[1.75rem]">{t('auth.loginTitle')}</h1>
    <>
      {new URLSearchParams(location.search).get('changed') === '1' && <p className="mt-4 text-sm text-ink" role="status">{t('security.passwordChanged')}</p>}
      <form noValidate className="mt-6 flex flex-col gap-4" onSubmit={event => void submit(event)}>
        <FormLayout defaultOptionality="required">
          <Field
            id="speaking-email" ref={accountRef} placeholder={t('auth.account')} label={t('auth.account')}
            hint={t('auth.accountHint')}
            error={showValidation ? accountError : undefined}
            type="text" autoComplete="username" required maxLength={200}
            value={account} onChange={event => { setAccount(event.target.value); setError(null); }}
          />
          <PasswordField id="speaking-password" ref={passwordRef} placeholder={t('auth.password')} error={showValidation ? passwordError : undefined} label={t('auth.password')} autoComplete="current-password" required maxLength={128} value={password} onChange={event => { setPassword(event.target.value); setError(null); }} />
        </FormLayout>
        {error && <p role="alert" className="text-sm text-danger">{t(error)}</p>}
        <Button type="submit" size="lg" fullWidth disabled={submitting}>{submitting ? t('auth.submitting') : t('auth.login')}</Button>
      </form>
      <nav aria-label={t('security.forgot')} className="mt-4 border-t border-line pt-3">
        <p className="font-semibold">{t('security.forgot')}</p>
        <div className="flex flex-wrap gap-x-5">
          <Link className={helpLink} to="/forgot-password?kind=student">{t('security.student')}</Link>
          <Link className={helpLink} to="/forgot-password?kind=staff">{locale==='vi'?'Giáo viên / Quản trị viên':locale==='en'?'Teacher / Admin':'老師／管理員'}</Link>
        </div>
      </nav>
    </>
  </PublicAuthLayout>;
}
