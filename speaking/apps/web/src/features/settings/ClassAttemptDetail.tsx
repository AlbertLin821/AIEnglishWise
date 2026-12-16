import { RecordingTiming } from '../speaking/RecordingTiming';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingTaskTitle, speakWiseFromDetails } from '@speakingwise/shared';
import { Button, ErrorState, LoadingState } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { ScoreSummary } from '../progress/ScoreSummary';
import { AttemptFeedback } from '../progress/AttemptFeedback';
import { DiscussionHistory } from '../progress/DiscussionHistory';

interface Detail {
  id: string; startedAt: string; status: string; questionIndex: number; promptSnapshot: string | null;
  user: { name: string; email: string; deletedAt: string | null }; task: { title: string; prompt: string };
  recordings: Array<{ id: string; durationMs: number; status: string; error: string | null; transcript: { text: string; provider: string } | null }>;
  score: { overall: number | null; dimensions: Record<string, number>; details: unknown; model: string; promptVersion: string; feedback: Array<{ id: string; title: string; body: string }> } | null;
}
function ClassAudio({ path, transcript }: { path: string; transcript?: string }) {
  const { t } = useTranslation(); const [url, setUrl] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  async function load() { setBusy(true); setError(false); try { setUrl(URL.createObjectURL(await api.blob(path))); } catch { setError(true); } finally { setBusy(false); } }
  return <div className="flex flex-col gap-2">{url ? <RecordingTiming key={url} source={url} transcript={transcript} /> : <div><Button variant="outline" disabled={busy} onClick={() => void load()}>{t('speak.playback')}</Button></div>}{error && <p role="alert" className="text-sm">{t('progress.audioError')} <Button variant="outline" disabled={busy} onClick={() => void load()}>{t('common.retry')}</Button></p>}</div>;
}
export function ClassAttemptDetail({ classId, attemptId, onClose }: { classId: string; attemptId: string; onClose: () => void }) {
  const { t, i18n } = useTranslation(); const userId = useSession(state => state.user?.id); const heading = useRef<HTMLHeadingElement>(null);
  const query = useQuery({ queryKey: ['class-attempt', userId, classId, attemptId], queryFn: () => api.get<Detail>(`/teaching/classes/${classId}/attempts/${attemptId}`) });
  useEffect(() => { heading.current?.focus(); }, [attemptId, query.data]);
  return <section className="border-t border-line pt-5"><h3 className="mb-4 text-lg font-semibold">{t('progress.view')}</h3><div className="flex flex-col gap-5">
    <div><Button variant="outline" onClick={onClose}>{t('common.back')}</Button></div>
    {query.isPending && <LoadingState label={t('common.loading')} />}
    {query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    {query.data && <>
      <h3 ref={heading} tabIndex={-1} className="break-words text-xl font-semibold">{query.data.user.name} · {speakingTaskTitle(query.data.task.title, i18n.resolvedLanguage)} · {query.data.questionIndex + 1}</h3>
      <p className="break-words text-sm text-ink-soft">{query.data.user.email} · {new Date(query.data.startedAt).toLocaleString()}{query.data.user.deletedAt ? ` · ${t('security.deleted')}` : ''}</p>
      <p className="whitespace-pre-wrap break-words text-sm" lang="en">{query.data.promptSnapshot ?? query.data.task.prompt}</p>
      {query.data.recordings.map(recording => <section key={recording.id} className="flex flex-col gap-3 border-t border-line pt-4"><h4 className="font-medium">{t('speak.playback')} · {(recording.durationMs / 1000).toFixed(1)} s</h4>
        <ClassAudio transcript={recording.transcript?.text} path={`/teaching/classes/${classId}/attempts/${attemptId}/recordings/${recording.id}/audio`} />
        <h4 className="font-medium">{t('speak.transcriptTitle')}</h4><p className="whitespace-pre-wrap break-words text-sm" lang="en">{recording.transcript?.text || t('speak.transcriptEmpty')}</p>
        {['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(recording.error ?? '') && <p className="text-sm">{t('cafp.invalid')}</p>}
      </section>)}
      {query.data.score ? <section className="border-t border-line pt-4"><ScoreSummary teacher score={query.data.score} />
        {!speakWiseFromDetails(query.data.score.details) && !query.data.score.promptVersion.startsWith('speaking-cafp-') && query.data.score.feedback.map(row => <div key={row.id} className="mt-4"><h4 className="font-medium">{row.title}</h4><p className="mt-1 whitespace-pre-wrap break-words text-sm">{row.body}</p></div>)}
        <p className="mt-4 break-words text-xs text-ink-soft">{query.data.score.model} · {query.data.score.promptVersion}</p>
      </section> : <p className="text-sm text-ink-soft">{t(query.data.status === 'FAILED' ? 'speak.scoringFailed' : 'speak.scoring')}</p>}
      <AttemptFeedback key={attemptId} attemptId={attemptId} teacher graded={Boolean(query.data.score)} />
      <DiscussionHistory attemptId={attemptId} />
    </>}
  </div></section>;
}
