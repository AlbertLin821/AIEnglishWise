import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../../components/Layout';
import PasswordInput from '../../components/PasswordInput';
import { authApi } from '../../api';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';

type VerifiedStudent = {
  id: number;
  studentId: string;
  name: string;
  schoolName: string;
  classIds: number[];
  classNames: string[];
  className: string;
};

const StudentLogin: React.FC = () => {
  const [studentId, setStudentId] = useState('');
  const [password, setPassword] = useState('');
  const tokenRef = useRef('');
  const [verifiedStudent, setVerifiedStudent] = useState<VerifiedStudent | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { t } = useStudentLocale();
  const confirmDialogRef = useRef<HTMLDivElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await authApi.studentVerify(studentId.trim(), password);
      tokenRef.current = response.data.accessToken;
      setPassword('');
      setVerifiedStudent(response.data.student);
    } catch (err: any) {
      setError(err.response?.data?.message || t('login.errorNotFound'));
    } finally {
      setLoading(false);
    }
  };

  const confirmStudent = () => {
    if (!verifiedStudent) return;
    localStorage.setItem('studentToken', tokenRef.current);
    localStorage.setItem('student', JSON.stringify(verifiedStudent));
    navigate('/student/exams');
  };

  useEffect(() => {
    if (!verifiedStudent) return;

    confirmButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setVerifiedStudent(null);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = confirmDialogRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [verifiedStudent]);

  return (
    <Layout>
      <div className="flex justify-center">
        <div className="card modal-card modal-card--md">
          <div className="text-center mb-xl">
            <h2>{t('login.title')}</h2>
          </div>

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label className="form-label" htmlFor="student-id">{t('login.label')}</label>
              <input
                id="student-id"
                name="studentId"
                type="text"
                autoComplete="username"
                spellCheck={false}
                className="form-input"
                placeholder={t('login.placeholder')}
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="student-password">{t('login.password')}</label>
              <PasswordInput id="student-password" name="password" autoComplete="current-password"
                value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={128} />
            </div>

            {error && <div className="alert alert-danger mb-md" role="alert" aria-live="assertive">{error}</div>}

            <button
              type="submit"
              className="btn btn-primary btn-lg w-full"
              disabled={loading}
              aria-busy={loading}
            >
              {loading ? <span className="spinner" role="status" aria-label={t('login.query')} /> : t('login.query')}
            </button>
          </form>
          <p className="mt-md text-sm"><Link to="/student/forgot-password">{t('login.forgot')}</Link></p>
        </div>
      </div>

      {verifiedStudent && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="student-confirm-title">
          <div className="card modal-card modal-card--sm" ref={confirmDialogRef}>
            <h3 id="student-confirm-title" className="mb-md">{t('login.confirmTitle')}</h3>
            <div className="student-confirm-list mb-lg">
              <div>
                <span className="text-sm text-secondary">{t('login.school')}</span>
                <strong>{verifiedStudent.schoolName}</strong>
              </div>
              <div>
                <span className="text-sm text-secondary">{t('login.classLabel')}</span>
                <strong>{verifiedStudent.className}</strong>
              </div>
              <div>
                <span className="text-sm text-secondary">{t('login.studentId')}</span>
                <strong>{verifiedStudent.studentId}</strong>
              </div>
              <div>
                <span className="text-sm text-secondary">{t('login.name')}</span>
                <strong>{verifiedStudent.name}</strong>
              </div>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setVerifiedStudent(null)}
              >
                {t('login.backEdit')}
              </button>
              <button ref={confirmButtonRef} type="button" className="btn btn-primary" onClick={confirmStudent}>
                {t('login.confirmEnter')}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default StudentLogin;
