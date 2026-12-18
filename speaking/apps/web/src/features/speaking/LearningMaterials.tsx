import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';
import type { ShadowResult } from '@speakingwise/shared';
import { api, ApiError } from '../../lib/api';
import { useSession } from '../../lib/session';

interface Row { sentence: string; explanation: string; audioId: string | null }
interface Material { exampleZh: string; explanations: Row[]; version: number; hasAudio: boolean; audioName: string | null }
const empty: Material = { exampleZh: '', explanations: [], version: 0, hasAudio: false, audioName: null };
const AUDIO_ACCEPT = 'audio/mpeg,audio/wav,audio/mp4,audio/ogg,audio/webm,.mp3,.wav,.m4a,.ogg,.webm';
const AUDIO_LIMIT = 20 * 1024 * 1024;

function ExampleAudio({ path }: { path: string }) {
  const { t } = useTranslation(); const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return <div className="flex flex-col gap-3"><h3 className="font-semibold">{t('material.audio')}</h3>
    {url ? <audio controls preload="metadata" src={url} className="w-full" aria-label={t('material.audio')} onError={() => { setError(true); setUrl(''); }} /> : <Button type="button" variant="outline" disabled={busy} onClick={() => { setBusy(true); setError(false); void api.blob(path).then(blob => setUrl(URL.createObjectURL(blob))).catch(() => setError(true)).finally(() => setBusy(false)); }}>{t(busy ? 'common.loading' : 'material.play')}</Button>}
    {error && <p role="alert" className="text-sm text-danger">{t('material.error')}</p>}
  </div>;
}

/** Plays a stored sentence recording, loading it on first press. */
function useStoredAudio(path?: string) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => () => { audio.current?.pause(); if (audio.current?.src) URL.revokeObjectURL(audio.current.src); }, []);
  async function play() {
    if (!path) return;
    setError(false);
    try {
      if (!audio.current) { setBusy(true); audio.current = new Audio(URL.createObjectURL(await api.blob(path))); }
      audio.current.currentTime = 0;
      await audio.current.play();
    } catch { setError(true); } finally { setBusy(false); }
  }
  return { play, busy, error };
}

const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
function speak(text: string, onEnd: () => void) {
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = 0.9;
  const voice = window.speechSynthesis.getVoices().find(item => item.lang.startsWith('en-US')) ?? window.speechSynthesis.getVoices().find(item => item.lang.startsWith('en'));
  if (voice) utterance.voice = voice;
  utterance.onend = onEnd; utterance.onerror = onEnd;
  window.speechSynthesis.speak(utterance);
}

const MAX_SHADOW_MS = 20000;
type ShadowState = { phase: 'idle' } | { phase: 'recording' } | { phase: 'checking' } | { phase: 'done'; result: ShadowResult } | { phase: 'error'; message: string };

function SentenceRow({ row, index, taskId, query }: { row: Row; index: number; taskId: string; query: URLSearchParams }) {
  const { t } = useTranslation();
  const suffix = query.toString() ? `?${query}` : '';
  const teacher = useStoredAudio(row.audioId ? `/learning-materials/${taskId}/sentence-audio/${row.audioId}${suffix}` : undefined);
  const [speaking, setSpeaking] = useState(false);
  const [shadow, setShadow] = useState<ShadowState>({ phase: 'idle' });
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => { window.clearTimeout(timer.current); recorder.current?.stream.getTracks().forEach(track => track.stop()); if (canSpeak()) window.speechSynthesis.cancel(); }, []);

  async function start() {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setShadow({ phase: 'error', message: t('sentences.micDenied') }); return; }
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream);
    recorder.current = media;
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    media.onstop = () => {
      stream.getTracks().forEach(track => track.stop());
      window.clearTimeout(timer.current);
      void check(new Blob(chunks, { type: media.mimeType || 'audio/webm' }));
    };
    media.start();
    setShadow({ phase: 'recording' });
    timer.current = window.setTimeout(() => { if (media.state === 'recording') media.stop(); }, MAX_SHADOW_MS);
  }
  async function check(blob: Blob) {
    setShadow({ phase: 'checking' });
    const form = new FormData();
    form.append('file', blob, 'shadow.webm');
    form.append('index', String(index));
    query.forEach((value, key) => form.append(key, value));
    try { setShadow({ phase: 'done', result: await api.form<ShadowResult>(`/learning-materials/${taskId}/shadow`, form) }); }
    catch (error) { setShadow({ phase: 'error', message: error instanceof ApiError && error.status === 503 ? t('sentences.unavailable') : t('material.error') }); }
  }

  const result = shadow.phase === 'done' ? shadow.result : null;
  return <li className="flex flex-col gap-3 py-4 pl-1">
    <p className="break-words font-medium leading-relaxed" lang="en">
      {result ? result.words.map((word, i) => <span key={i}>{i > 0 && ' '}{word.heard ? word.text : <><span className="text-danger underline decoration-wavy underline-offset-4">{word.text}</span><span className="sr-only">{t('sentences.unheard')}</span></>}</span>) : row.sentence}
    </p>
    {row.explanation && <p className="whitespace-pre-wrap break-words text-ink-soft">{row.explanation}</p>}
    <div className="flex flex-wrap gap-2">
      {row.audioId && <Button type="button" variant="outline" disabled={teacher.busy} onClick={() => void teacher.play()}>{teacher.busy ? t('common.loading') : t('sentences.playTeacher')}</Button>}
      {canSpeak() && <Button type="button" variant="outline" aria-pressed={speaking}
        onClick={() => { if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); } else { setSpeaking(true); speak(row.sentence, () => setSpeaking(false)); } }}>
        {speaking ? t('sentences.stopSpeak') : t('sentences.speak')}
      </Button>}
      {typeof MediaRecorder !== 'undefined' && (shadow.phase === 'recording'
        ? <Button type="button" onClick={() => recorder.current?.stop()}>{t('sentences.stopShadow')}</Button>
        : <Button type="button" disabled={shadow.phase === 'checking'} onClick={() => void start()}>{t('sentences.shadow')}</Button>)}
    </div>
    <div role="status" aria-live="polite" className="text-sm">
      {shadow.phase === 'recording' && <p>{t('sentences.recording')}</p>}
      {shadow.phase === 'checking' && <p>{t('sentences.checking')}</p>}
      {result && <p>{result.heardCount === result.total ? t('sentences.allHeard') : t('sentences.result', { heard: result.heardCount, total: result.total })} <span className="text-ink-soft">{t('sentences.notScore')}</span></p>}
    </div>
    {teacher.error && <p role="alert" className="text-sm text-danger">{t('material.error')}</p>}
    {shadow.phase === 'error' && <p role="alert" className="text-sm text-danger">{shadow.message}</p>}
  </li>;
}

export function LearningMaterialsView({ taskId, attemptId, sessionId }: { taskId: string; attemptId?: string; sessionId?: string }) {
  const { t } = useTranslation(); const userId = useSession(s => s.user?.id);
  const params = new URLSearchParams({ ...(attemptId ? { attemptId } : {}), ...(sessionId ? { sessionId } : {}) });
  const query = `?${params}`;
  const resource = useQuery({ queryKey: ['learning-material', userId, taskId, attemptId, sessionId], queryFn: () => api.get<Material>(`/learning-materials/${taskId}${query}`), retry: false });
  return <Panel title={t('material.title')} headerVariant="band">
    {resource.isPending ? <LoadingState label={t('common.loading')} /> : resource.isError ? resource.error instanceof ApiError && resource.error.status === 403 ? <p className="text-sm text-ink-soft">{t('material.locked')}</p> : <ErrorState title={t('material.error')} retryLabel={t('common.retry')} onRetry={() => void resource.refetch()} /> : <div className="flex flex-col gap-5">
      {!resource.data.exampleZh && !resource.data.explanations.length && !resource.data.hasAudio && <EmptyState title={t('material.empty')} />}
      {resource.data.exampleZh && <section><h3 className="mb-2 font-semibold">{t('material.example')}</h3><p className="whitespace-pre-wrap break-words leading-relaxed">{resource.data.exampleZh}</p></section>}
      {resource.data.hasAudio && <ExampleAudio key={resource.data.version} path={`/learning-materials/${taskId}/audio${query}`} />}
      {resource.data.explanations.length > 0 && <section>
        <h3 className="mb-1 font-semibold">{t('sentences.title')}</h3>
        <p className="text-sm text-ink-soft">{t('sentences.studentHelp')}</p>
        <ol className="list-decimal divide-y divide-line pl-5">{resource.data.explanations.map((row, i) => <SentenceRow key={`${resource.data.version}:${i}`} row={row} index={i} taskId={taskId} query={params} />)}</ol>
      </section>}
    </div>}
  </Panel>;
}

export type MaterialHandle = {
  save: (id: string) => Promise<void>;
  /** Puts AI model answer sentences into the list. Sentences that already have audio stay. */
  fillSentences: (sentences: string[]) => void;
};
type EditorProps = { taskId?: string; onDirty: (dirty: boolean) => void };
type EditorRow = Row & { file?: File };
type EditorMaterial = Omit<Material, 'explanations'> & { explanations: EditorRow[] };

function EditorSentenceAudio({ path }: { path: string }) {
  const { t } = useTranslation();
  const stored = useStoredAudio(path);
  return <>
    <Button type="button" variant="outline" disabled={stored.busy} onClick={() => void stored.play()}>{stored.busy ? t('common.loading') : t('sentences.playTeacher')}</Button>
    {stored.error && <p role="alert" className="text-sm text-danger">{t('material.error')}</p>}
  </>;
}

export const LearningMaterialsEditor = forwardRef<MaterialHandle, EditorProps>(function LearningMaterialsEditor(
  { taskId, onDirty }, ref,
) {
  const { t } = useTranslation();
  const [value, update] = useState<EditorMaterial>(empty);
  const [dirty, mark] = useState(false);
  const [file, select] = useState<File>();
  const [oversize, setOversize] = useState(false);
  const [preview, setPreview] = useState('');
  const [removeAudio, remove] = useState(false);
  const [initialId] = useState(taskId);
  const path = (id: string) => `/learning-materials/${id}`;
  const original = useQuery({
    queryKey: ['teacher-material', initialId],
    enabled: !!initialId,
    queryFn: () => api.get<Material>(path(initialId!)),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [initialized, ready] = useState(!initialId);
  useEffect(() => {
    if (!initialized && original.data) { update(original.data); ready(true); }
  }, [initialized, original.data]);
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function setValue(next: typeof value) { update(next); mark(true); onDirty(true); }
  function setRow(index: number, patch: Partial<EditorRow>) {
    setValue({ ...value, explanations: value.explanations.map((row, i) => i === index ? { ...row, ...patch } : row) });
  }
  useImperativeHandle(ref, () => ({
    async save(id) {
      if (!dirty) return;
      const rows = value.explanations.filter(row => row.sentence.trim());
      const { exampleZh, version } = value;
      let saved = await api.put<Material>(path(id), { exampleZh, version, removeAudio, explanations: rows.map(({ sentence, explanation, audioId }) => ({ sentence, explanation, audioId })) });
      update(saved);
      remove(false);
      if (file) {
        const data = new FormData();
        data.append('file', file);
        data.append('version', String(saved.version));
        saved = await api.form<Material>(path(id) + '/audio', data);
        update(saved);
        select(undefined);
      }
      for (const [index, row] of rows.entries()) {
        if (!row.file) continue;
        const data = new FormData();
        data.append('file', row.file);
        data.append('version', String(saved.version));
        saved = await api.form<Material>(`${path(id)}/sentences/${index}/audio`, data);
        update(saved);
      }
      mark(false);
      onDirty(false);
    },
    fillSentences(sentences) {
      const kept = value.explanations.filter(row => row.audioId || row.file);
      setValue({ ...value, explanations: [...kept, ...sentences.map(sentence => ({ sentence, explanation: '', audioId: null }))].slice(0, 100) });
    },
  }));
  if (!initialized) return original.isError
    ? <ErrorState title={t('material.error')} retryLabel={t('common.retry')} onRetry={() => void original.refetch()} />
    : <LoadingState label={t('common.loading')} />;
  return <div className="flex min-w-0 flex-col gap-4">
    <p className="text-sm text-ink-soft">{t('material.afterSubmit')}</p>
    <label className="flex flex-col gap-2 text-sm">{t('material.example')}<textarea rows={5} maxLength={20000} className="w-full rounded-md border border-line px-3 py-2" value={value.exampleZh} onChange={e => setValue({ ...value, exampleZh: e.target.value })} /></label>

    <section className="flex min-w-0 flex-col gap-3" aria-labelledby="sentence-list-title">
      <h3 id="sentence-list-title" className="font-medium">{t('sentences.title')}</h3>
      <p className="text-sm text-ink-soft">{t('sentences.help')} {t('material.audioHelp')}</p>
      {value.explanations.length === 0 && <p className="text-sm text-ink-soft">{t('material.empty')}</p>}
      <ol className="flex min-w-0 flex-col gap-3">
        {value.explanations.map((row, i) => <li key={i} className="flex min-w-0 flex-col gap-3 rounded-md border border-line p-3">
          <label className="flex flex-col gap-2 text-sm">{t('material.sentence')} {i + 1}
            <textarea rows={2} maxLength={4000} lang="en" className="w-full rounded-md border border-line px-3 py-2" value={row.sentence} onChange={e => setRow(i, { sentence: e.target.value })} />
          </label>
          <label className="flex flex-col gap-2 text-sm">{t('sentences.explanation')}
            <textarea rows={2} maxLength={4000} className="w-full rounded-md border border-line px-3 py-2" value={row.explanation} onChange={e => setRow(i, { explanation: e.target.value })} />
          </label>
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{t('sentences.audio')}</span>
            {row.file ? <>
              <span className="min-w-0 break-all">{row.file.name}</span>
              <span className="text-ink-soft">{t('sentences.pendingAudio')}</span>
              <Button type="button" variant="outline" onClick={() => setRow(i, { file: undefined })}>{t('sentences.cancelAudio')}</Button>
            </> : row.audioId && taskId ? <>
              <EditorSentenceAudio path={`${path(taskId)}/sentence-audio/${row.audioId}`} />
              <Button type="button" variant="outline" onClick={() => setRow(i, { audioId: null })}>{t('sentences.removeAudio')}</Button>
            </> : null}
            <label className="relative inline-flex min-h-11 cursor-pointer items-center rounded-md border border-line px-3 focus-within:outline-2 focus-within:outline-offset-2">
              {t('sentences.chooseAudio')}
              <input type="file" accept={AUDIO_ACCEPT} className="sr-only" onChange={e => {
                const chosen = e.target.files?.[0];
                e.target.value = '';
                if (!chosen) return;
                setOversize(chosen.size > AUDIO_LIMIT);
                if (chosen.size <= AUDIO_LIMIT) setRow(i, { file: chosen });
              }} />
            </label>
          </div>
          <div><Button type="button" variant="outline" onClick={() => setValue({ ...value, explanations: value.explanations.filter((_, j) => j !== i) })}>{t('material.remove')}</Button></div>
        </li>)}
      </ol>
      <div>
        <Button type="button" variant="outline" disabled={value.explanations.length >= 100}
          onClick={() => setValue({ ...value, explanations: [...value.explanations, { sentence: '', explanation: '', audioId: null }] })}>
          {t('material.add')}
        </Button>
      </div>
    </section>

    <details className="staff-fold">
      <summary>{t('material.audio')}</summary>
      <div className="flex min-w-0 flex-col gap-3">
        <label className="flex min-w-0 flex-col gap-2 text-sm">{t('material.upload')}
          <input type="file" className="max-w-full" accept={AUDIO_ACCEPT}
            onChange={e => {
              const chosen = e.target.files?.[0];
              e.target.value = '';
              if (!chosen) return;
              setOversize(chosen.size > AUDIO_LIMIT);
              if (chosen.size > AUDIO_LIMIT) return;
              select(chosen);
              remove(false);
              setValue(value);
            }} />
        </label>
        {file && <><span className="break-all">{file.name}</span>
          {preview && <audio controls className="w-full" src={preview} aria-label={t('material.audio')} />}
          <Button type="button" variant="outline" onClick={() => select(undefined)}>{t('material.removeAudio')}</Button>
        </>}
        {!file && !removeAudio && value.hasAudio && taskId && <>
          <span className="break-all">{value.audioName}</span>
          <ExampleAudio key={value.version} path={path(taskId) + '/audio'} />
          <Button type="button" variant="outline" onClick={() => { remove(true); setValue(value); }}>{t('material.removeAudio')}</Button>
        </>}
      </div>
    </details>
    {oversize && <p role="alert" className="text-danger">{t('material.error')} 20 MB</p>}
  </div>;
});
