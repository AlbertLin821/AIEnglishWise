import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api';
import { materialLabels } from './materialLabels';
import './QuestionLearningMaterial.css';
type Material = { exampleZh: string; explanations: { sentence: string; explanation: string }[]; version: number };
export default function QuestionLearningMaterial({ questionId, sessionId, locale, editable = false }: { questionId: number; sessionId?: number; locale: string; editable?: boolean }) {
  const text = materialLabels(locale);
  const [value, setValueState] = useState<Material>({ exampleZh: '', explanations: [], version: 0 });
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState<'' | 'error' | 'locked'>(''), [saved, setSaved] = useState(false);
  const generation = useRef(0);
  function setValue(next: Material) { setValueState(next); setSaved(false); }
  const load = useCallback(async (token = generation.current) => {
    setLoading(true); setError('');
    try { const res = await api.get<Material>(`/question-materials/${questionId}${sessionId ? `?sessionId=${sessionId}` : ''}`); if (token === generation.current) setValue(res.data); }
    catch (caught) { if (token === generation.current) setError((caught as { response?: { status: number } }).response?.status === 403 ? 'locked' : 'error'); }
    finally { if (token === generation.current) setLoading(false); }
  }, [questionId, sessionId]);
  useEffect(() => { const token = ++generation.current; void load(token); return () => { generation.current++; }; }, [load]);
  async function save() {
    setBusy(true); setError(''); setSaved(false);
    try { const res = await api.put<Material>(`/question-materials/${questionId}`, { exampleZh: value.exampleZh, explanations: value.explanations, version: value.version }); setValue(res.data); setSaved(true); }
    catch { setError('error'); } finally { setBusy(false); }
  }
  if (!editable && !loading && !error && !value.exampleZh.trim() && value.explanations.length === 0) return null;
  return <section className="content-section question-learning-material" aria-label={text.title}>
    <h3 className="mb-md">{text.title}</h3>
    {loading ? <p role="status" className="text-secondary">{text.loading}</p> : editable ? <fieldset disabled={busy} className="flex flex-col gap-md">
      <p className="text-sm text-secondary">{text.after}</p>
      <label className="form-group">{text.example}<textarea rows={5} maxLength={20000} className="form-input" value={value.exampleZh} onChange={e => setValue({ ...value, exampleZh: e.target.value })} /></label>
      <h4>{text.explanations}</h4>
      {value.explanations.map((row, i) => <div key={i} className="content-section flex flex-col gap-sm">
        <label className="form-group">{text.sentence} {i + 1}<textarea rows={2} maxLength={4000} className="form-input" value={row.sentence} onChange={e => setValue({ ...value, explanations: value.explanations.map((r, j) => i === j ? { ...r, sentence: e.target.value } : r) })} /></label>
        <label className="form-group">{text.explanation} {i + 1}<textarea rows={3} maxLength={4000} className="form-input" value={row.explanation} onChange={e => setValue({ ...value, explanations: value.explanations.map((r, j) => i === j ? { ...r, explanation: e.target.value } : r) })} /></label>
        <button type="button" className="btn btn-secondary" onClick={() => setValue({ ...value, explanations: value.explanations.filter((_, j) => i !== j) })}>{text.remove}</button>
      </div>)}
      <div className="material-actions"><button type="button" className="btn btn-secondary" disabled={value.explanations.length >= 100} onClick={() => setValue({ ...value, explanations: [...value.explanations, { sentence: '', explanation: '' }] })}>{text.add}</button><button type="button" className="btn btn-primary" onClick={() => void save()}>{text.save}</button><button type="button" className="btn btn-secondary" disabled={loading || busy} onClick={() => void load()}>{text.reload}</button></div>
    </fieldset> : !error && <>
      {!value.exampleZh && !value.explanations.length && <p className="text-secondary">{text.empty}</p>}
      {value.exampleZh && <section className="exam-result-block"><h4 className="mb-sm">{text.example}</h4><p className="whitespace-pre-wrap break-words leading-relaxed">{value.exampleZh}</p></section>}
      {value.explanations.length > 0 && <section className="exam-result-block"><h4 className="mb-sm">{text.explanations}</h4><ol className="flex flex-col gap-md">{value.explanations.map((row, i) => <li key={i}><p className="break-words font-medium">{i + 1}. {row.sentence}</p><p className="mt-sm whitespace-pre-wrap break-words leading-relaxed text-secondary">{row.explanation}</p></li>)}</ol></section>}
    </>}
    {saved && <p role="status" className="mt-sm">{text.saved}</p>}
    {error && <p role="alert" className="mt-sm text-danger">{text[error]}</p>}
    {error && !(editable && !loading) && <button type="button" className="btn btn-secondary mt-sm" disabled={loading || busy} onClick={() => void load()}>{text.reload}</button>}
  </section>;
}
