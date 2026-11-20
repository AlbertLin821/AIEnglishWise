import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { clearDraft, loadDraft, saveDraft } from './draftStore';
import type { Recorder } from './useRecorder';

export interface DiscussionRound { id: string; index: number; status: string; studentEndMs: number; audioEndMs: number; studentText: string | null; question: string | null; source: string; model: string | null; promptVersion: string | null; errorCode: string | null; playCount: number; studentAudioUrl: string | null; examinerAudioUrl: string | null }
export function DynamicDiscussion({ recorder, exam = false }: { recorder: Recorder; exam?: boolean }) {
  const { t } = useTranslation();
  const [rounds, setRounds] = useState<DiscussionRound[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null), url = useRef<string | null>(null), startMs = useRef(0), working = useRef(false), current = useRef(recorder); current.current = recorder;
  const runId = recorder.run?.id;
  const key = `discussion-turn:${runId}`;
  const active = ['recording', 'paused'].includes(recorder.status);
  const last = rounds.at(-1);
  const refresh = async () => { if (runId) { const data = await api.get<{ rounds: DiscussionRound[] }>(`/discussions/${runId}`); setRounds(data.rounds); return data.rounds; } return []; };
  const replace = (row: DiscussionRound) => setRounds(rows => [...rows.filter(item => item.id !== row.id), row].sort((a,b) => a.index-b.index));
  useEffect(() => { setRounds([]); setError(''); if (runId) void refresh().catch(() => setError(t('discussion.loadFailed'))); }, [runId]);
  useEffect(() => () => { audio.current?.pause(); window.speechSynthesis?.cancel(); if (url.current) URL.revokeObjectURL(url.current); }, []);
  async function action(work: () => Promise<void>) {
    if (working.current) return; working.current = true; setBusy(true); setError('');
    try { await work(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); try { await refresh(); } catch { /* The saved request remains available for retry. */ } }
    finally { working.current = false; setBusy(false); }
  }
  async function opening() {
    if (!runId || !await recorder.setTurn('WAITING')) return;
    const row = await api.post<DiscussionRound>(`/discussions/${runId}/opening`, { requestId: crypto.randomUUID() }); replace(row);
  }
  async function next() {
    if (!runId || !await recorder.setTurn('WAITING')) return;
    let pending = JSON.parse(localStorage.getItem(key) ?? 'null') as { requestId: string; studentEndMs: number; audioEndMs: number } | null;
    let segment = await loadDraft(key);
    if (!pending || !segment) {
      const captured = await recorder.captureSegment(last?.audioEndMs ?? 0); segment = captured.blob;
      pending = { requestId: crypto.randomUUID(), studentEndMs: Math.min(180000, Math.round(current.current.elapsed*1000)), audioEndMs: captured.audioEndMs };
      if (!await saveDraft(key, segment)) throw new Error(t('history.localSaveFailed'));
      localStorage.setItem(key, JSON.stringify(pending));
    }
    const body = new FormData(); body.append('audio', segment, 'student.wav');
    Object.entries(pending).forEach(([name, value]) => body.append(name, String(value)));
    const row = await api.form<DiscussionRound>(`/discussions/${runId}/next`, body); replace(row);
    await clearDraft(key); localStorage.removeItem(key);
  }
  async function backup() {
    if (!last) return;
    replace(await api.post<DiscussionRound>(`/discussions/rounds/${last.id}/backup`)); await clearDraft(key); localStorage.removeItem(key);
  }
  async function play() {
    if (!last?.question || !await recorder.setTurn('EXAMINER')) return;
    const playKey = `discussion-play:${last.id}`, requestId = localStorage.getItem(playKey) ?? crypto.randomUUID();
    localStorage.setItem(playKey, requestId);
    try {
      await api.post(`/discussions/rounds/${last.id}/play`, { requestId });
      setPlaying(true);
      const done = () => { setPlaying(false); void current.current.setTurn('WAITING'); void refresh(); if (!exam) localStorage.removeItem(playKey); };
      if (last.examinerAudioUrl) {
        const blob = await api.blob(`/discussions/rounds/${last.id}/audio/examiner`);
        if (url.current) URL.revokeObjectURL(url.current); url.current = URL.createObjectURL(blob);
        const player = new Audio(url.current); audio.current = player; player.onended = done; player.onerror = () => { done(); setError(t('discussion.audioFailed')); }; await player.play();
      } else if ('speechSynthesis' in window) {
        const speech = new SpeechSynthesisUtterance(last.question); speech.lang = 'en-US'; speech.onend = done; speech.onerror = () => { done(); setError(t('discussion.audioFailed')); }; window.speechSynthesis.speak(speech);
      } else { done(); setError(t('discussion.audioFailed')); }
    } catch (caught) { setPlaying(false); await recorder.setTurn('WAITING'); throw caught; }
  }
  async function respond() { startMs.current = last?.studentEndMs ?? 0; await recorder.setTurn('STUDENT'); }
  const nextRef = useRef(() => undefined as void); nextRef.current = () => { void action(next); };
  useEffect(() => { if (recorder.status === 'recording' && recorder.elapsed*1000-startMs.current >= 60000 && recorder.elapsed < 179.8 && !working.current) nextRef.current(); }, [recorder.elapsed, recorder.status]);
  return <section aria-label={t('discussion.title')} className="flex flex-col gap-3 border-t border-line pt-4">
    <h3 className="font-medium text-ink">{t('discussion.title')}</h3><p className="text-sm text-ink-soft">{t(exam ? 'discussion.examRule' : 'discussion.practiceRule')}</p>
    {!runId && <p className="text-sm">{t('discussion.begin')}</p>}
    {last?.question && <><p lang="en" className="text-lg text-ink">{last.question}</p><p className="text-sm text-ink-soft">{t(`discussion.${last.source === 'ai' ? 'ai' : last.source === 'teacher_opening' ? 'opening' : 'backup'}`)}{last.model ? ` (${last.model}, ${last.promptVersion})` : ''}</p>{!last.examinerAudioUrl && <p className="text-sm text-ink-soft">{t('discussion.browserVoice')}</p>}</>}
    {busy && <p role="status">{t('discussion.processing')}</p>}{error && <p role="alert" className="text-danger">{error}</p>}
    {active && <div className="flex flex-wrap gap-2">
      {!last && <Button disabled={busy || recorder.syncing} onClick={() => void action(opening)}>{t('discussion.open')}</Button>}
      {last?.status === 'ready' && <><Button variant="outline" disabled={busy || playing || recorder.status === 'recording' || (exam && last.playCount > 0)} onClick={() => void action(play)}>{t('discussion.listen')}</Button><Button disabled={busy || playing || recorder.status === 'recording' || recorder.syncing || (exam && last.playCount === 0)} onClick={() => void action(respond)}>{t('discussion.respond')}</Button></>}
      {last && (recorder.status === 'recording' || last.status !== 'ready' || localStorage.getItem(key)) && <Button variant="outline" disabled={busy || playing || recorder.syncing || (recorder.status === 'recording' && recorder.elapsed*1000-last.studentEndMs < 1000)} onClick={() => void action(next)}>{t(last.status === 'failed' ? 'discussion.retry' : 'discussion.next')}</Button>}
      {last?.status === 'failed' && <Button variant="outline" disabled={busy} onClick={() => void action(backup)}>{t('discussion.useBackup')}</Button>}
    </div>}
    {rounds.length > 0 && <details><summary className="cursor-pointer py-2">{t('discussion.history')}</summary><ol className="flex flex-col gap-4">{rounds.map(row => <li key={row.id}>{row.studentText && <p lang="en"><strong>{t('discussion.student')}: </strong>{row.studentText}</p>}{row.question && <p lang="en"><strong>{t('discussion.examiner')}: </strong>{row.question}</p>}</li>)}</ol></details>}
  </section>;
}
