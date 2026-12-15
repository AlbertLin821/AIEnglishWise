import { AttemptFeedback } from '../progress/AttemptFeedback';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, ErrorState, LoadingState, Panel, Waveform } from '@speakingwise/ui';
import { phaseAt, scoreLabel, type AssessmentUnit } from '@speakingwise/shared';
import { api } from '../../lib/api';
import { taskMediaSource } from '../../lib/task-media';
import { useSession } from '../../lib/session';
import { TaskContent, type TaskContentShape } from '../speaking/TaskContent';
import { useRecorder } from '../speaking/useRecorder';
import { DynamicDiscussion } from '../speaking/DynamicDiscussion';
import { RecordingControls } from '../speaking/RecordingControls';
import { LearningMaterialsView } from '../speaking/LearningMaterials';

interface Session {
  id: string; status: string; endsAt: string; serverNow: number; currentItemId: string | null;
  unit: AssessmentUnit | null;
  items: Array<{ id: string; taskId: string; state: { units: AssessmentUnit[]; unitIndex: number; startedAt: number | null; done: boolean; skipped: number[] }; task: { title: string; prompt: string; taskType: string; content: TaskContentShape } }>;
  attempts: Array<{ id: string; taskId: string; questionIndex: number; status: string; recordingRun?: { reason: string | null } | null; score: { overall: number } | null }>;
}
interface Exam { id: string; examId: string; classId: string; className: string; canStart: boolean; maxRuns: number; usedRuns: number; name: string; type: string; sections: Array<{ taskCount: number }> }

export function MockPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const client = useQueryClient();
  const userId = useSession((state) => state.user?.id);
  const exams = useQuery({ queryKey: ['available-assessments', userId], queryFn: () => api.get<Exam[]>('/sessions/available') });
  const history = useQuery({ queryKey: ['sessions', userId], queryFn: () => api.get<Array<{ id: string; name: string; status: string; createdAt: string }>>('/sessions') });
  const id = params.get('session');
  async function start(examId: string, classId: string) {
    setBusy(true); setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      const session = await api.post<{ id: string }>('/sessions', { examId, classId });
      setParams({ session: session.id });
      void client.invalidateQueries({ queryKey: ['sessions'] });
    } catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  if (id) return <MockSession key={id} id={id} onExit={() => { setParams({}); void client.invalidateQueries({ queryKey: ['sessions'] }); }} />;
  return <div className="flex flex-col gap-6">
    <div><h1 className="text-2xl font-semibold text-ink">{t('mock.title')}</h1><p className="mt-2 text-sm text-ink-soft">{t('assessment.instructions')}</p></div>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {exams.isPending && <LoadingState label={t('common.loading')} />}
    {exams.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void exams.refetch()} />}
    {exams.data?.length === 0 && <EmptyState title={t('common.empty')} />}
    <div className="grid gap-5 md:grid-cols-3">{exams.data?.map((exam) => <Panel key={exam.id} title={exam.name} headerVariant="band"><p className="mb-3 text-ink">{exam.className}</p><p className="mb-5 text-sm text-ink-soft">{t('publication.maxRuns')}: {exam.usedRuns} / {exam.maxRuns}</p><Button disabled={busy || !exam.canStart} onClick={() => void start(exam.examId, exam.classId)}>{t(busy ? 'common.loading' : 'assessment.start')}</Button></Panel>)}</div>
    {history.data && history.data.length > 0 && <Panel title={t('assessment.sessions')} headerVariant="band"><ul className="divide-y divide-line">{history.data.map((session) => <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p>{session.name}</p><p className="text-sm text-ink-soft">{new Date(session.createdAt).toLocaleString()} · {t(`assessment.${session.status}`)}</p></div><Button variant="outline" onClick={() => setParams({ session: session.id })}>{t(session.status === 'IN_PROGRESS' ? 'assessment.resume' : 'assessment.result')}</Button></li>)}</ul></Panel>}
    {history.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void history.refetch()} />}
  </div>;
}

function MockSession({ id, onExit }: { id: string; onExit: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const query = useQuery({ queryKey: ['session', id], queryFn: () => api.get<Session>(`/sessions/${id}`), refetchInterval: 3000 });
  const session = query.data;
  async function finish() {
    setBusy(true); setError('');
    try { await api.post(`/sessions/${id}/submit`); await query.refetch(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  if (query.isPending) return <LoadingState label={t('common.loading')} />;
  if (query.isError || !session) return <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />;
  const item = session.items.find((entry) => entry.id === session.currentItemId);
  const total = session.items.reduce((sum, entry) => sum + entry.state.units.length, 0);
  const completed = session.items.reduce((sum, entry) => sum + Math.min(entry.state.unitIndex, entry.state.units.length), 0);
  return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold text-ink">{t('mock.title')}</h1><span className="tabular text-sm text-ink-soft">{t('assessment.progress')} · {completed} / {total}</span></div>
    <progress aria-label={t('assessment.progress')} max={total} value={completed} className="h-2 w-full accent-brand" />
    {session.status === 'IN_PROGRESS' && item && session.unit ? <ExamQuestion key={`${item.id}:${session.unit.index}`} session={session} item={item} unit={session.unit} refresh={() => query.refetch().then(() => undefined)} /> : <Panel title={t(`assessment.${session.status}`)} headerVariant="band">
      {session.status === 'IN_PROGRESS' ? <><p className="mb-4">{t('assessment.readySubmit')}</p><Button disabled={busy} onClick={() => void finish()}>{t('assessment.submit')}</Button></> : <>
        <p className="mb-4 text-sm text-ink-soft">{t('assessment.resultNotice')}</p>
        <ul className="divide-y divide-line">{session.items.flatMap((entry) => entry.state.units.map((unit) => {
          const attempt = session.attempts.find((answer) => answer.taskId === entry.taskId && answer.questionIndex === unit.index);
          return <li key={`${entry.id}:${unit.index}`} className="flex flex-wrap justify-between gap-3 py-3"><div><p>{entry.task.title} · {unit.index + 1}</p><p className="mt-1 text-sm text-ink-soft">{unit.prompt}</p></div>{attempt ? <Link className="text-brand underline" to={`/progress/${attempt.id}`}>{attempt.score ? scoreLabel(attempt.score) : attempt.recordingRun?.reason && ['BLANK', 'TOO_SHORT'].includes(attempt.recordingRun.reason) ? t(`recording.${attempt.recordingRun.reason}`) : t(attempt.status === 'FAILED' ? 'assessment.failed' : 'speak.scoring')}</Link> : <span className="text-ink-soft">{t('assessment.skipped')}</span>}</li>;
        }))}</ul>
        {session.status === 'SUBMITTED' && <div className="mt-5 flex flex-col gap-5">{session.items.map(entry => <LearningMaterialsView key={entry.id} taskId={entry.taskId} sessionId={session.id} />)}</div>}
      </>}
      {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
    </Panel>}
    <Button variant="outline" onClick={onExit}>{t('common.back')}</Button>
  </div>;
}

function ExamQuestion({ session, item, unit, refresh }: { session: Session; item: Session['items'][number]; unit: AssessmentUnit; refresh: () => Promise<void> }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now());
  const offset = useRef(session.serverNow - Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uploaded, setUploaded] = useState(session.attempts.some((answer) => answer.taskId === item.taskId && answer.questionIndex === unit.index && answer.status !== 'IN_PROGRESS'));
  const clock = phaseAt(unit, item.state.startedAt ?? session.serverNow, now + offset.current);
  const spoken = useRef(false);
  const notesKey = `exam-notes:${session.id}:${item.id}`;
  const [notes, setNotes] = useState(() => { try { return localStorage.getItem(notesKey) ?? ''; } catch { return ''; } });
  const discussion = Boolean(unit.studentBudgetSec);
  const recorder = useRecorder({ draftKey: `exam:${session.id}:${item.id}:${unit.index}`, maxSeconds: unit.studentBudgetSec ?? unit.answerSec, context: { taskId: item.taskId, mode: 'EXAM', sessionId: session.id, questionIndex: unit.index, notes } });
  useEffect(() => { if (recorder.uploaded) { setUploaded(true); void refresh(); } }, [recorder.uploaded?.id]);
  const questionAudio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 200); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    let active = true;
    let release = () => undefined as void;
    if (clock.phase === 'listening' && !spoken.current && 'speechSynthesis' in window) {
      spoken.current = true;
      const url = item.task.content.audio?.find((audio) => audio.index === unit.index)?.url;
      if (url) { void taskMediaSource(url).then(source => { if (!active) { source.release(); return; } release = source.release; const audio = new Audio(source.url); questionAudio.current = audio; void audio.play().catch(() => setError(t('speak.audioRetry'))); }).catch(() => { if (active) setError(t('speak.audioRetry')); }); }
      else if (item.task.taskType !== 'LISTEN_AND_REPEAT') { const utterance = new SpeechSynthesisUtterance(unit.prompt); utterance.lang = 'en-US'; window.speechSynthesis.speak(utterance); }
      else setError(t('speak.assetPending'));
    }
    if (clock.phase !== 'listening' && spoken.current) window.speechSynthesis?.cancel();
    return () => { active = false; release(); if (clock.phase === 'listening') { questionAudio.current?.pause(); window.speechSynthesis?.cancel(); } };
  }, [clock.phase, unit.prompt]);
  useEffect(() => {
    if (!['answering', 'preparing', 'reading', 'listening'].includes(clock.phase) && recorder.status === 'recording') recorder.stop();
  }, [clock.phase, recorder.status, recorder.stop]);
  async function save() {
    if (!recorder.blob) return;
    setBusy(true); setError('');
    try {
      await recorder.submit();
      setUploaded(true); recorder.discardDraft(); await refresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  async function advance(skip: boolean) {
    setBusy(true); setError('');
    try { await api.post(`/sessions/${session.id}/advance`, { itemId: item.id, questionIndex: unit.index, skip }); await refresh(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  const currentAnswer = session.attempts.find(row => row.taskId === item.taskId && row.questionIndex === unit.index);
  const recorded = recorder.status === 'recorded';
  const pendingUpload = recorded && !uploaded && !recorder.uploaded && !recorder.syncing;
  return <Panel title={item.task.title} headerVariant="band" aside={<span role="timer" aria-live="off" className="tabular font-semibold text-brand">{t(`assessment.${clock.phase}`)} · {discussion && clock.phase === 'answering' ? Math.max(0, 180 - Math.floor(recorder.elapsed)) : clock.remaining}s</span>}>
    <div className="flex flex-col gap-5">
      <TaskContent taskType={item.task.taskType} content={item.task.content} prompt={item.task.prompt} activeIndex={unit.index} selectionDisabled examMode notes={notes} onNotesChange={(value) => { setNotes(value); try { localStorage.setItem(notesKey, value); } catch { /* Audio drafts use IndexedDB independently. */ } }} />
      <p className="text-sm text-ink-soft">{t('assessment.lockNotice')}</p>
      <RecordingControls recorder={recorder} discussion={discussion} />
      {uploaded && currentAnswer && <AttemptFeedback attemptId={currentAnswer.id} practice={false} adviceOnly />}
      {discussion && <DynamicDiscussion recorder={recorder} exam />}
      {recorder.error && <p role="alert" className="text-danger">{recorder.error}</p>}
      {error && <p role="alert" className="text-danger">{error}</p>}
      <div>
        <p role="status" className="min-h-5 text-sm font-medium text-ink">
          {uploaded ? t('speak.submitted')
            : recorder.status === 'recording' ? t('speak.recording')
            : recorder.status === 'paused' ? t('recording.paused')
            : recorder.status === 'requesting' ? t('recording.requesting')
            : pendingUpload ? t('recording.unsent')
            : recorded ? t('speak.recorded') : null}
        </p>
        <Waveform analyser={recorder.analyser} audioBuffer={recorder.audioBuffer} height={64} idle={recorder.status === 'idle'} />
      </div>
      {recorder.url && <audio controls src={recorder.url} className="w-full" />}
      {recorder.restored && <p className="text-sm text-brand">{t('speak.draftRestored')}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={recorded || uploaded ? 'outline' : 'primary'} disabled={busy || uploaded || recorder.syncing || clock.phase !== 'answering' || ['requesting','blocked'].includes(recorder.status) || recorder.status === 'recorded' || Boolean(recorder.quota?.remaining === 0 && !['recording', 'paused', 'suspended'].includes(recorder.status))} onClick={() => ['recording', 'paused'].includes(recorder.status) ? recorder.stop() : void recorder.start()}>{t(['recording', 'paused'].includes(recorder.status) ? 'speak.stop' : 'speak.record')}</Button>
        <Button variant={pendingUpload ? 'primary' : 'outline'} disabled={busy || uploaded || recorder.syncing || !recorder.blob || recorder.status !== 'recorded'} onClick={() => void save()}>{t(uploaded ? 'speak.submitted' : error || (recorded && recorder.error) ? 'recording.retryUpload' : 'speak.submit')}</Button>
        <Button variant={uploaded ? 'primary' : 'outline'} disabled={busy || !uploaded} onClick={() => void advance(false)}>{t('progress.next')}</Button>
        <div className="flex w-full flex-wrap items-center justify-end gap-2 border-t border-line pt-3 md:ml-auto md:w-auto md:border-t-0 md:border-l md:pt-0 md:pl-5">
          {recorded && !uploaded && <p id="skip-warning" className="text-sm text-ink">{t('recording.skipWarning')}</p>}
          <Button variant="ghost" aria-describedby={recorded && !uploaded ? 'skip-warning' : undefined} disabled={busy || uploaded || ['recording', 'paused', 'requesting'].includes(recorder.status)} onClick={() => void advance(true)}>{t('assessment.skip')}</Button>
        </div>
      </div>
    </div>
  </Panel>;
}
