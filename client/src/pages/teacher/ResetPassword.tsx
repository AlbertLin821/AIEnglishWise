import React, { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import Layout from '../../components/Layout';
import PasswordInput from '../../components/PasswordInput';
import { authApi } from '../../api';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';

const ResetPassword: React.FC = () => {
  const { t, locale } = useTeacherLocale();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      return setError(t('reset.mismatch'));
    }
    if (newPassword.length < 8) {
      return setError(t('reset.tooShort'));
    }

    setMessage('');
    setError('');
    setLoading(true);

    try {
      const response = await authApi.resetPassword(email, code, newPassword);
      setMessage(response.data.message);
      setTimeout(() => navigate('/teacher/login'), 3000);
    } catch (err: any) {
      setError(err.response?.data?.message || t('reset.invalid'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="flex justify-center">
        <div className="card modal-card modal-card--sm">
          <div className="text-center mb-xl">
            <h1 className="mb-xs">{t('reset.title')}</h1>
            <p className="text-sm text-secondary">{t('reset.subtitle')}</p>
          </div>

          {!message ? (
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label" htmlFor="reset-email">{t('login.email')}</label>
                <input
                  id="reset-email"
                  autoComplete="username"
                  type="email"
                  className="form-input"
                  placeholder={t('login.emailPlaceholder')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reset-code">{t('reset.token')}</label>
                <input
                  id="reset-code"
                  autoComplete="one-time-code"
                  type="text"
                  className="form-input"
                  placeholder={t('reset.tokenPlaceholder')}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reset-password">{t('reset.newPassword')}</label>
                <PasswordInput
                  id="reset-password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  className="form-input"
                  placeholder={t('reset.newPasswordPlaceholder')}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <p className="text-sm text-secondary mt-sm" aria-live="polite">{newPassword.length === 0 ? (locale === 'en' ? 'Use 8–128 characters.' : '請使用 8 至 128 個字元。') : newPassword.length < 8 ? (locale === 'en' ? `Add ${8 - newPassword.length} more characters.` : `還需要 ${8 - newPassword.length} 個字元。`) : newPassword.length > 128 ? (locale === 'en' ? 'Use no more than 128 characters.' : '密碼不可超過 128 個字元。') : (locale === 'en' ? 'Password meets the requirements.' : '密碼符合規則。')}</p>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reset-confirm">{t('reset.confirmPassword')}</label>
                <PasswordInput
                  id="reset-confirm"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  className="form-input"
                  placeholder={t('reset.confirmPasswordPlaceholder')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>

              {error && <div className="alert alert-danger mb-md" role="alert">{error}</div>}

              <button
                type="submit"
                className="btn btn-primary btn-lg w-full"
                disabled={loading}
              >
                {loading ? <span className="spinner" role="status" aria-label={locale === 'en' ? 'Resetting password' : '正在重設密碼'} /> : t('reset.submit')}
              </button>
            </form>
          ) : (
            <div className="text-center">
              <div className="alert alert-success mb-lg" role="status">{message}</div>
              <p className="text-sm text-secondary">{t('reset.successRedirect')}</p>
              <div className="mt-md">
                <Link to="/teacher/login" className="btn btn-primary w-full">{t('reset.loginNow')}</Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default ResetPassword;
