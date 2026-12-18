import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api';
import Layout from '../../components/Layout';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';

export default function StudentPreferences() {
  const { locale } = useStudentLocale(), navigate = useNavigate();
  const [language, setLanguage] = useState('en-zh'), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false), [loaded, setLoaded] = useState(false);
  const text = locale === 'en'
    ? { title: 'Feedback language', help: 'Used when your teacher has not set a feedback language. Existing attempts keep their original language. This does not change the interface or English questions.', save: 'Save preference', saved: 'Preference saved.', error: 'Could not save or load your preference. Try again.', loading: 'Loading…', retry: 'Reload', back: 'Back to assessments' }
    : { title: '回饋語言偏好', help: '老師未指定回饋語言時，使用你的偏好。已開始的場次保留原設定，不會改變介面語言或英文題目。', save: '儲存偏好', saved: '偏好已儲存。', error: '無法讀取或儲存偏好，請重試。', loading: '載入中…', retry: '重新載入', back: '返回測驗與練習' };
  async function load() {
    setLoading(true); setError(''); setLoaded(false);
    try { const response = await api.get('/auth/student/feedback-preference'); setLanguage(response.data.feedbackLanguage); setLoaded(true); }
    catch { setError(text.error); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    if (!localStorage.getItem('studentToken')) { navigate('/student/login', { replace: true }); return; }
    void load();
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy || !loaded) return;
    setBusy(true); setSaved(false); setError('');
    try { await api.post('/auth/student/feedback-preference', { feedbackLanguage: language }); setSaved(true); }
    catch { setError(text.error); }
    finally { setBusy(false); }
  }
  return <Layout><div className="flex justify-center"><section className="card modal-card modal-card--md" aria-labelledby="feedback-preference-title">
    <h1 id="feedback-preference-title">{text.title}</h1><p className="text-secondary mb-lg">{text.help}</p>
    {loading ? <p role="status">{text.loading}</p> : <form onSubmit={save} aria-busy={busy}>
      <label className="form-label" htmlFor="student-feedback-language">{text.title}</label>
      <select className="form-input mb-md" id="student-feedback-language" value={language} disabled={busy || !loaded} onChange={event => { setLanguage(event.target.value); setSaved(false); }}>
        <option value="en-zh">English + 繁體中文</option><option value="en-vi">English + Tiếng Việt</option><option value="zh-TW">繁體中文</option><option value="en">English</option><option value="vi">Tiếng Việt</option>
      </select><button className="btn btn-primary" disabled={busy || !loaded} type="submit">{busy ? text.loading : text.save}</button>
    </form>}
    {error && <div role="alert"><p>{error}</p><button className="btn btn-secondary" type="button" disabled={busy || loading} onClick={() => void load()}>{text.retry}</button></div>}
    {saved && <p role="status" className="mt-md text-success font-bold">{text.saved}</p>}<p className="mt-lg"><Link to="/student/exams">{text.back}</Link></p>
  </section></div></Layout>;
}
