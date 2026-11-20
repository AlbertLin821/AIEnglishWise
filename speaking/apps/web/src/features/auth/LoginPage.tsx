import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Field } from '@speakingwise/ui';
import { loginSchema } from '@speakingwise/shared';
import { ApiError } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { useSession } from '../../lib/session';
import { PublicAuthLayout } from './PublicAuthLayout';

export function LoginPage({ writing = false }: { writing?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const locale = useLocale(state => state.locale);
  const signIn = useSession(state => state.signIn);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (submitting) return; setError('');
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) { setError(t('auth.failed')); return; }
    setSubmitting(true);
    try {
      await signIn(parsed.data.email, parsed.data.password);
      const from = (location.state as { from?: string } | null)?.from;
      const staff = ['ADMIN', 'TEACHER'].includes(useSession.getState().user?.role ?? '');
      const safePath = from?.startsWith('/') && !from.startsWith('//') && !from.includes('\\');
      const restricted = /^\/teaching(?:[/?#]|$)/.test(from ?? '');
      const authPage = /^\/(?:login|register|forgot-password|reset-password)(?:[/?#]|$)/.test(from ?? '');
      navigate(safePath && !authPage && (!restricted || staff) ? from! : staff ? '/teaching' : '/', { replace: true });
    } catch (caught) { setError(caught instanceof ApiError && caught.status === 401 ? t('auth.failed') : t('common.error')); }
    finally { setSubmitting(false); }
  }
  return <PublicAuthLayout section={writing ? 'Writing' : 'Speaking'}>
    <nav aria-label={locale === 'en' ? 'Learning platform' : locale === 'vi' ? 'Nền tảng học tập' : '學習平台'} className="mb-6 grid grid-cols-2 gap-2">
      <Link to="/login" aria-current={!writing ? 'page' : undefined} className={`inline-flex min-h-11 items-center justify-center rounded-md border px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand ${!writing ? 'border-brand bg-brand text-white' : 'border-line text-ink hover:border-brand'}`}>Speaking</Link>
      <Link to="/writing/login" aria-current={writing ? 'page' : undefined} className={`inline-flex min-h-11 items-center justify-center rounded-md border px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand ${writing ? 'border-brand bg-brand text-white' : 'border-line text-ink hover:border-brand'}`}>Writing</Link>
    </nav>
    <h1 className="text-2xl font-semibold text-ink">{writing ? (locale === 'en' ? 'Sign in to Writing' : locale === 'vi' ? 'Đăng nhập Writing' : '登入 Writing') : t('auth.loginTitle')}</h1>
    {writing ? <div className="mt-6 flex flex-col gap-4">
      <a href="/student/login" className="inline-flex min-h-12 items-center justify-center rounded-md bg-brand px-5 font-medium text-white hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand">{locale === 'en' ? 'Student sign in' : locale === 'vi' ? 'Đăng nhập học sinh' : '學生登入'}</a>
      <a href="/teacher/login" className="inline-flex min-h-12 items-center justify-center rounded-md border border-line px-5 font-medium text-ink hover:border-brand focus-visible:outline-2 focus-visible:outline-brand">{locale === 'en' ? 'Teacher / administrator sign in' : locale === 'vi' ? 'Đăng nhập giáo viên / quản trị viên' : '老師／管理員登入'}</a>
    </div> : <>
      {new URLSearchParams(location.search).get('changed') === '1' && <p className="mt-4 text-sm text-ink" role="status">{t('security.passwordChanged')}</p>}
      <form className="mt-6 flex flex-col gap-4" onSubmit={event => void submit(event)}>
        <Field id="speaking-email" label={t('auth.email')} type="email" autoComplete="username" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} />
        <Field id="speaking-password" label={t('auth.password')} type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={event => setPassword(event.target.value)} />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button type="submit" size="lg" fullWidth disabled={submitting}>{submitting ? t('auth.submitting') : t('auth.login')}</Button>
      </form>
      <p className="mt-5"><Link to="/forgot-password" className="text-sm text-brand underline">{t('security.forgot')}</Link></p>
      <p className="mt-4 text-sm text-ink-soft">{t('security.managed')}</p>
    </>}
  </PublicAuthLayout>;
}
