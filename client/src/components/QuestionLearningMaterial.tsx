import { useEffect, useRef, useState } from 'react';
import api from '../api';
import './QuestionLearningMaterial.css';
type Material = { exampleZh: string; explanations: { sentence: string; explanation: string }[]; version: number };
export function materialLabels(locale: string) {
  const zh = { title: '範例與逐句解析', example: '中文範例（選填）', explanations: '逐句解析（選填）', sentence: '原句', explanation: '中文解析', add: '新增一句解析', remove: '移除此句', save: '儲存範例與解析', reload: '重新載入教材', after: '學生交卷後才開放。範例與解析都可留空，與 AI 回饋分開。', empty: '尚未提供範例與解析。', locked: '交卷後才能查看範例與解析。', error: '無法完成操作，請重試；教材若已更新，請重新載入。', loading: '載入教材中…', saved: '教材已儲存。', close: '關閉教材編輯' };
  const en: typeof zh = { title: 'Example and sentence explanations', example: 'Chinese example (optional)', explanations: 'Sentence explanations (optional)', sentence: 'Original sentence', explanation: 'Chinese explanation', add: 'Add sentence explanation', remove: 'Remove sentence', save: 'Save example and explanations', reload: 'Reload material', after: 'Available after submission. Both sections are optional and separate from AI feedback.', empty: 'No example or explanation has been provided.', locked: 'Submit the assessment to view examples and explanations.', error: 'Unable to complete. Retry or reload updated material.', loading: 'Loading material…', saved: 'Material saved.', close: 'Close material editor' };
  const vi: typeof zh = { title: 'Bài mẫu và giải thích từng câu', example: 'Bài mẫu tiếng Trung (tùy chọn)', explanations: 'Giải thích từng câu (tùy chọn)', sentence: 'Câu gốc', explanation: 'Giải thích tiếng Trung', add: 'Thêm giải thích một câu', remove: 'Xóa câu này', save: 'Lưu bài mẫu và giải thích', reload: 'Tải lại tài liệu', after: 'Chỉ mở sau khi nộp bài. Cả hai mục tùy chọn, tách biệt với phản hồi AI.', empty: 'Chưa có bài mẫu và giải thích.', locked: 'Nộp bài để xem bài mẫu và giải thích.', error: 'Không thể hoàn tất. Thử lại hoặc tải tài liệu mới.', loading: 'Đang tải tài liệu…', saved: 'Đã lưu tài liệu.', close: 'Đóng chỉnh sửa tài liệu' };
  return locale === 'en' ? en : locale === 'vi' ? vi : zh;
}
export default function QuestionLearningMaterial({ questionId, sessionId, locale, editable = false }: { questionId: number; sessionId?: number; locale: string; editable?: boolean }) {
  const text = materialLabels(locale);
  const [value, setValueState] = useState<Material>({ exampleZh: '', explanations: [], version: 0 });
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false);
  const generation = useRef(0);
  function setValue(next: Material) { setValueState(next); setSaved(false); }
  async function load(token = generation.current) {
    setLoading(true); setError('');
    try { const res = await api.get<Material>(`/question-materials/${questionId}${sessionId ? `?sessionId=${sessionId}` : ''}`); if (token === generation.current) setValue(res.data); }
    catch (caught) { if (token === generation.current) setError((caught as { response?: { status: number } }).response?.status === 403 ? text.locked : text.error); }
    finally { if (token === generation.current) setLoading(false); }
  }
  useEffect(() => { const token = ++generation.current; void load(token); return () => { generation.current++; }; }, [questionId, sessionId]);
  async function save() {
    setBusy(true); setError(''); setSaved(false);
    try { const res = await api.put<Material>(`/question-materials/${questionId}`, { exampleZh: value.exampleZh, explanations: value.explanations, version: value.version }); setValue(res.data); setSaved(true); }
    catch { setError(text.error); } finally { setBusy(false); }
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
    {error && <p role="alert" className="mt-sm text-danger">{error}</p>}
    {error && !(editable && !loading) && <button type="button" className="btn btn-secondary mt-sm" disabled={loading || busy} onClick={() => void load()}>{text.reload}</button>}
  </section>;
}
