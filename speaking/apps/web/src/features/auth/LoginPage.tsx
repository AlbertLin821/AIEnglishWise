import { PasswordField } from './PasswordField';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Field, FormLayout } from '@speakingwise/ui';
import { loginSchema } from '@speakingwise/shared';
import { ApiError } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { useSession } from '../../lib/session';
import { PublicAuthLayout } from './PublicAuthLayout';

const platformTab = 'inline-flex min-h-12 items-center justify-center border-b-2 border-transparent px-2 text-base font-semibold text-ink-soft hover:text-brand aria-[current=page]:border-brand aria-[current=page]:bg-brand-light aria-[current=page]:text-brand focus-visible:bg-brand! focus-visible:text-white! focus-visible:outline-hidden!';
const helpLink = 'inline-flex min-h-11 min-w-11 items-center rounded-md px-2 text-base font-medium text-brand underline underline-offset-4 hover:bg-brand-lighter decoration-1';

export function LoginPage({ writing = false }: { writing?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const locale = useLocale(state => state.locale);
  const signIn = useSession(state => state.signIn);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<'auth.failed' | 'common.error' | null>(null);
  const [showValidation, setShowValidation] = useState(false);
  const accountRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const localTest = import.meta.env.VITE_LOCAL_TEST_ACCOUNTS === 'true';
  const account = email.trim();
  const identifier = localTest && (account === 'admin' || account === 'teacher')
    ? `${account}@${writing ? 'writing' : 'speaking'}.outwise.local` : account;
  const parsed = writing
    ? { success: true as const, data: { email: identifier, password } }
    : loginSchema.safeParse({ email: identifier, password });
  const invalidEmail = !parsed.success && parsed.error.issues.some(issue => issue.path[0] === 'email');
  const accountError = !email.trim() ? t('auth.enterAccount') : invalidEmail ? t('auth.enterValidEmail') : undefined;
  const passwordError = password ? undefined : t('auth.enterPassword');
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setShowValidation(true);
    if (accountError || passwordError || !parsed.success) {
      (accountError ? accountRef : passwordRef).current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      if (writing) {
        const response = await fetch('/api/auth/sign-in', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account: parsed.data.email, password: parsed.data.password }),
        });
        if (!response.ok) {
          setError(response.status === 401 ? 'auth.failed' : 'common.error');
          return;
        }
        const session = await response.json();
        if (!['admin', 'teacher', 'student'].includes(session.role) || !session.accessToken) {
          setError('common.error'); return;
        }
        ['studentToken', 'student', 'token', 'teacher'].forEach(key => localStorage.removeItem(key));
        if (session.role === 'student') {
          localStorage.setItem('studentToken', session.accessToken);
          localStorage.setItem('student', JSON.stringify(session.student));
          window.location.assign('/student/exams');
        } else {
          localStorage.setItem('token', session.accessToken);
          localStorage.setItem('teacher', JSON.stringify(session.teacher));
          window.location.assign('/teacher/overview');
        }
        return;
      }
      await signIn(parsed.data.email, parsed.data.password);
      const from = (location.state as { from?: string } | null)?.from;
      const staff = ['ADMIN', 'TEACHER'].includes(useSession.getState().user?.role ?? '');
      const safePath = from?.startsWith('/') && !from.startsWith('//') && !from.includes('\\');
      const restricted = /^\/teaching(?:[/?#]|$)/.test(from ?? '');
      const authPage = /^\/(?:login|register|forgot-password|reset-password)(?:[/?#]|$)/.test(from ?? '');
      navigate(safePath && !authPage && (!restricted || staff) ? from! : staff ? '/teaching' : '/', { replace: true });
    } catch (caught) { setError(caught instanceof ApiError && caught.status === 401 ? 'auth.failed' : 'common.error'); }
    finally { setSubmitting(false); }
  }
  return <PublicAuthLayout section={writing ? 'Writing' : 'Speaking'}>
    <nav aria-label={locale === 'en' ? 'Learning platform' : locale === 'vi' ? 'Nền tảng học tập' : '學習平台'} className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(min(100%,7em),1fr))] border-b border-line">
      <Link to="/login" aria-current={!writing ? 'page' : undefined} className={platformTab}>Speaking</Link>
      <Link to="/writing/login" aria-current={writing ? 'page' : undefined} className={platformTab}>Writing</Link>
    </nav>
    <h1 className="min-w-0 wrap-anywhere text-2xl leading-tight font-semibold text-ink sm:text-[1.75rem]">{writing ? (locale === 'en' ? 'Sign in to Writing' : locale === 'vi' ? 'Đăng nhập Writing' : '登入 Writing') : t('auth.loginTitle')}</h1>
    <>
      {new URLSearchParams(location.search).get('changed') === '1' && <p className="mt-4 text-sm text-ink" role="status">{t('security.passwordChanged')}</p>}
      <form noValidate className="mt-6 flex flex-col gap-4" onSubmit={event => void submit(event)}>
        <FormLayout defaultOptionality="required">
          <Field
            id="speaking-email" ref={accountRef} placeholder={writing ? t('auth.account') : t('auth.email')} label={t('auth.account')}
            hint={t(writing ? 'auth.writingAccountHint' : 'auth.speakingAccountHint')}
            error={showValidation ? accountError : undefined}
            type={writing || localTest ? 'text' : 'email'} autoComplete="username" required maxLength={254}
            value={email} onChange={event => { setEmail(event.target.value); setError(null); }}
          />
          <PasswordField id="speaking-password" ref={passwordRef} placeholder={t('auth.password')} error={showValidation ? passwordError : undefined} label={t('auth.password')} autoComplete="current-password" required maxLength={128} value={password} onChange={event => { setPassword(event.target.value); setError(null); }} />
        </FormLayout>
        {error && <p role="alert" className="text-sm text-danger">{t(error)}</p>}
        <Button type="submit" size="lg" fullWidth disabled={submitting}>{submitting ? t('auth.submitting') : t('auth.login')}</Button>
      </form>
      <nav aria-label={t('security.forgot')} className="mt-4 border-t border-line pt-3">
        <p className="font-semibold">{t('security.forgot')}</p>
        <div className="flex flex-wrap gap-x-5">
          {writing?<a className={helpLink} href="/student/forgot-password">{t('security.student')}</a>:<Link className={helpLink} to="/forgot-password?kind=student">{t('security.student')}</Link>}
          {writing?<a className={helpLink} href="/teacher/forgot-password">{locale==='vi'?'Giáo viên / Quản trị viên':locale==='en'?'Teacher / Admin':'老師／管理員'}</a>:<Link className={helpLink} to="/forgot-password?kind=staff">{locale==='vi'?'Giáo viên / Quản trị viên':locale==='en'?'Teacher / Admin':'老師／管理員'}</Link>}
        </div>
      </nav>
    </>
  </PublicAuthLayout>;
}
