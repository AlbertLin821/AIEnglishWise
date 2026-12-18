import { useEffect, useRef, useState } from 'react';
import { writingApi } from '../api';
import AdviceFeedback from './AdviceFeedback';

export function ExamAdvice({ sessionId, questionId, answer, en }: { sessionId: number; questionId: number; answer: string; en: boolean }) {
  const [state, setState] = useState<{ used: number; limit: number; pending: boolean; history: { feedback: string }[] }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const response = await writingApi.revisionState(sessionId, questionId);
        if (active) setState(response.data);
      } catch { if (active) setError(en ? 'Could not load advice usage.' : '無法載入建議使用次數。'); }
    }
    void refresh();
    return () => { active = false; };
  }, [sessionId, questionId, en]);
  async function request() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    const key = `ai-revision-request:${sessionId}:${questionId}`;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      const id = saved?.answer === answer ? saved.id : crypto.randomUUID();
      sessionStorage.setItem(key, JSON.stringify({ id, answer }));
      const result = await writingApi.aiRevision(sessionId, questionId, answer, id);
      if (result.data.status === 'succeeded') sessionStorage.removeItem(key);
    } catch (e) {
      const response = (e as {response?: {data?: {message?: string}}}).response;
      if (response) sessionStorage.removeItem(key);
      setError(response?.data?.message ?? (en ? 'Please retry.' : '未能確認結果，請重試。'));
    } finally {
      try { setState((await writingApi.revisionState(sessionId, questionId)).data); }
      catch { setError(en ? 'Could not refresh usage.' : '無法更新建議次數，請重新整理。'); }
      finally { inFlight.current = false; setBusy(false); }
    }
  }
  // Pre/post tests allow no advice, so there is nothing to show.
  if (state && state.limit <= 0 && !state.history.length) return null;
  return <section className="card mt-md">
    <button type="button" className="btn btn-secondary" disabled={busy || !answer.trim() || !state || state.used >= state.limit} onClick={() => void request()}>
      {en ? 'Get AI advice' : '取得 AI 建議'} {state && `(${state.used}/${state.limit})`}
    </button>
    {error && <p role="alert">{error}</p>}
    {state?.history.map((row, index) => <div key={index} className="mt-md"><AdviceFeedback feedback={row.feedback} en={en} /></div>)}
  </section>;
}
