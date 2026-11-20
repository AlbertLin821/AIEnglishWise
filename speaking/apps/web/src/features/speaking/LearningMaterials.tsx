import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';
import { api, ApiError } from '../../lib/api';
import { useSession } from '../../lib/session';
interface Material { exampleZh: string; explanations: Array<{ sentence: string; explanation: string }>; version: number; hasAudio: boolean; audioName: string | null }
const empty: Material = { exampleZh: '', explanations: [], version: 0, hasAudio: false, audioName: null };
function ExampleAudio({ path }: { path: string }) {
  const { t } = useTranslation(); const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return <div className="flex flex-col gap-3"><h3 className="font-semibold">{t('material.audio')}</h3>
    {url ? <audio controls preload="metadata" src={url} className="w-full" aria-label={t('material.audio')} onError={() => { setError(true); setUrl(''); }} /> : <Button variant="outline" disabled={busy} onClick={() => { setBusy(true); setError(false); void api.blob(path).then(blob => setUrl(URL.createObjectURL(blob))).catch(() => setError(true)).finally(() => setBusy(false)); }}>{t(busy ? 'common.loading' : 'material.play')}</Button>}
    {error && <p role="alert" className="text-sm text-danger">{t('material.error')}</p>}
  </div>;
}
export function LearningMaterialsView({ taskId, attemptId, sessionId }: { taskId: string; attemptId?: string; sessionId?: string }) {
  const { t } = useTranslation(); const userId = useSession(s => s.user?.id);
  const query = `?${new URLSearchParams({ ...(attemptId ? { attemptId } : {}), ...(sessionId ? { sessionId } : {}) })}`;
  const resource = useQuery({ queryKey: ['learning-material', userId, taskId, attemptId, sessionId], queryFn: () => api.get<Material>(`/learning-materials/${taskId}${query}`), retry: false });
  return <Panel title={t('material.title')} headerVariant="band">
    {resource.isPending ? <LoadingState label={t('common.loading')} /> : resource.isError ? resource.error instanceof ApiError && resource.error.status === 403 ? <p className="text-sm text-ink-soft">{t('material.locked')}</p> : <ErrorState title={t('material.error')} retryLabel={t('common.retry')} onRetry={() => void resource.refetch()} /> : <div className="flex flex-col gap-5">
      {!resource.data.exampleZh && !resource.data.explanations.length && !resource.data.hasAudio && <EmptyState title={t('material.empty')} />}
      {resource.data.exampleZh && <section><h3 className="mb-2 font-semibold">{t('material.example')}</h3><p className="whitespace-pre-wrap break-words leading-relaxed">{resource.data.exampleZh}</p></section>}
      {resource.data.explanations.length > 0 && <section><h3 className="mb-2 font-semibold">{t('material.explanations')}</h3><ol className="list-decimal divide-y divide-line pl-5">{resource.data.explanations.map((row, i) => <li key={i} className="py-3 pl-1"><p className="break-words font-medium">{row.sentence}</p><p className="mt-2 whitespace-pre-wrap break-words text-ink-soft">{row.explanation}</p></li>)}</ol></section>}
      {resource.data.hasAudio && <ExampleAudio key={resource.data.version} path={`/learning-materials/${taskId}/audio${query}`} />}
    </div>}
  </Panel>;
}
export function LearningMaterialsEditor({ taskId }: { taskId: string }) {
  const { t } = useTranslation(); const [value, setValueState] = useState<Material>(empty); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [saved, setSaved] = useState(false); const alive = useRef(true);
  function setValue(next: Material) { setValueState(next); setSaved(false); }
  async function load() { setLoading(true); setError(''); try { const next = await api.get<Material>(`/learning-materials/${taskId}`); if (alive.current) setValue(next); } catch { if (alive.current) setError(t('material.error')); } finally { if (alive.current) setLoading(false); } }
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; }; }, [taskId]);
  async function persist(removeAudio = false) {
    setBusy(true); setError(''); setSaved(false);
    try { const response = await fetchMaterial({ exampleZh: value.exampleZh, explanations: value.explanations, version: value.version, removeAudio }); setValue(response); setSaved(true); }
    catch { setError(t('material.error')); } finally { setBusy(false); }
  }
  function fetchMaterial(body: unknown) { return api.put<Material>(`/learning-materials/${taskId}`, body); }
  async function upload(file?: File) {
    if (!file) return; setBusy(true); setError(''); setSaved(false);
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error();
      const text = await fetchMaterial({ exampleZh: value.exampleZh, explanations: value.explanations, version: value.version });
      setValue(text);
      const form = new FormData(); form.append('file', file); form.append('version', String(text.version));
      setValue(await api.form<Material>(`/learning-materials/${taskId}/audio`, form)); setSaved(true);
    }
    catch { setError(t('material.error')); } finally { setBusy(false); }
  }
  return <Panel title={t('material.title')} headerVariant="band"><div className="flex flex-col gap-4">
    <p className="text-sm text-ink-soft">{t('material.afterSubmit')} {t('material.optional')}</p>
    {loading ? <LoadingState label={t('common.loading')} /> : <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
      <label className="flex flex-col gap-2 text-sm">{t('material.example')}<textarea rows={5} maxLength={20000} className="w-full rounded-md border border-line px-3 py-2" value={value.exampleZh} onChange={e => setValue({ ...value, exampleZh: e.target.value })} /></label>
      <h3 className="font-semibold">{t('material.explanations')}</h3>
      {value.explanations.map((row, i) => <div key={i} className="flex flex-col gap-3 border-b border-line pb-4"><label className="flex flex-col gap-2 text-sm">{t('material.sentence')} {i + 1}<textarea rows={2} maxLength={4000} className="w-full rounded-md border border-line px-3 py-2" value={row.sentence} onChange={e => setValue({ ...value, explanations: value.explanations.map((r, j) => j === i ? { ...r, sentence: e.target.value } : r) })} /></label><label className="flex flex-col gap-2 text-sm">{t('material.explanation')} {i + 1}<textarea rows={3} maxLength={4000} className="w-full rounded-md border border-line px-3 py-2" value={row.explanation} onChange={e => setValue({ ...value, explanations: value.explanations.map((r, j) => j === i ? { ...r, explanation: e.target.value } : r) })} /></label><Button variant="outline" onClick={() => setValue({ ...value, explanations: value.explanations.filter((_, j) => j !== i) })}>{t('material.remove')}</Button></div>)}
      <div className="flex flex-wrap gap-3"><Button variant="outline" disabled={value.explanations.length >= 100} onClick={() => setValue({ ...value, explanations: [...value.explanations, { sentence: '', explanation: '' }] })}>{t('material.add')}</Button><Button onClick={() => void persist()}>{t('material.save')}</Button></div>
      <label className="flex flex-col gap-2 text-sm">{t('material.upload')}<input type="file" accept="audio/mpeg,audio/wav,audio/mp4,audio/ogg,audio/webm,.mp3,.wav,.m4a,.ogg,.webm" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label><p className="text-sm text-ink-soft">{t('material.audioHelp')}</p>
      {value.hasAudio && <><p className="break-all text-sm">{value.audioName}</p><ExampleAudio key={value.version} path={`/learning-materials/${taskId}/audio`} /><Button variant="outline" onClick={() => void persist(true)}>{t('material.removeAudio')}</Button></>}
    </fieldset>}
    {saved && <p role="status" className="text-sm">{t('material.saved')}</p>}{error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <Button variant="outline" disabled={busy || loading} onClick={() => void load()}>{t('material.reload')}</Button>
  </div></Panel>;
}
