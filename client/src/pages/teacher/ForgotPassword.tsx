import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../../components/Layout';
import { authApi } from '../../api';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';

const ForgotPassword: React.FC = () => {
  const { t } = useTeacherLocale();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setLoading(true);

    try {
      const response = await authApi.requestPasswordReset(email);
      setMessage(response.data.message);
    } catch (err: any) {
      setError(err.response?.data?.message || t('forgot.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="flex justify-center">
        <div className="card modal-card modal-card--sm">
          <div className="text-center mb-xl">
            <h1 className="mb-xs">{t('forgot.title')}</h1>
            <p className="text-sm text-secondary">{t('forgot.subtitle')}</p>
          </div>

          {!message ? (
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label" htmlFor="recovery-email">{t('login.email')}</label>
                <input
                  id="recovery-email"
                  autoComplete="username"
                  type="email"
                  className="form-input"
                  placeholder={t('login.emailPlaceholder')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {error && <div className="alert alert-danger mb-md" role="alert">{error}</div>}

              <button
                type="submit"
                className="btn btn-primary btn-lg w-full"
                disabled={loading}
              >
                {loading ? <span role="status">{t('forgot.submit')}…</span> : t('forgot.submit')}
              </button>
            </form>
          ) : (
            <div className="text-center">
              <div className="alert alert-success mb-lg" role="status">{message}</div>
              <div className="mb-lg text-sm text-secondary">{t('forgot.checkInbox')}</div>
              <Link
                to={`/teacher/reset-password?email=${encodeURIComponent(email.trim())}`}
                className="btn btn-primary w-full"
              >
                {t('forgot.goReset')}
              </Link>
              <div className="mt-md">
                <Link to="/teacher/login" className="text-sm text-primary">{t('forgot.back')}</Link>
              </div>
            </div>
          )}

          <div className="mt-xl text-center">
            <Link to="/teacher/login" className="text-xs text-secondary">{t('forgot.remember')}</Link>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default ForgotPassword;
