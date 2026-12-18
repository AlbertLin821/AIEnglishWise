import { RecordingTiming } from '../speaking/RecordingTiming';
import '../student-pages.css';
import { speakingCreditMessage } from '../../lib/speakingCreditError';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';
import { speakingTaskTitle, speakWiseFromDetails } from '@speakingwise/shared';

import { api } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { getRecording } from '../../lib/speakingApi';
import { useSession } from '../../lib/session';
import { LearningMaterialsView } from '../speaking/LearningMaterials';
import { ScoreSummary } from './ScoreSummary';
import { AttemptFeedback } from './AttemptFeedback';
import { DiscussionHistory } from './DiscussionHistory';

interface AttemptDetail {
  mode: string;
  questionIndex: number;
  questionPrompt: string;
  id: string;
  status: string;
  startedAt: string;
  task: { id: string; title: string; prompt: string };
  recordings: Array<{ id: string; durationMs: number }>;
}

function SavedRecording({ id, taskId, attemptId }: { id: string; taskId: string; attemptId: string }) {
  const { t, i18n } = useTranslation();
  const userId = useSession((state) => state.user?.id);
  const [audio, setAudio] = useState<string | null>(null);
  const [audioError, setAudioError] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['recording', userId, id],
    queryFn: () => getRecording(id),
    refetchInterval: (query) =>
      query.state.data?.score || query.state.data?.status === 'FAILED' || (query.state.data?.status === 'TRANSCRIBED' && !query.state.data?.scoreRequested) ? false : 3000,
  });

  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio);
    },
    [audio],
  );

  async function loadAudio() {
    setLoadingAudio(true);
    setAudioError(false);
    try {
      setAudio(URL.createObjectURL(await api.blob(`/recordings/${id}/audio`)));
    } catch {
      setAudioError(true);
    } finally {
      setLoadingAudio(false);
    }
  }

  async function scoreRecording(retry: boolean) {
    setRetrying(true);
    setRetryError('');
    try {
      if (retry) await api.post(`/recordings/${id}/retry`);
      else await api.post(`/recordings/${id}/score`, { requestId: crypto.randomUUID(), transcriptConfirmed: confirmed });
      const activityKey = `speaking-activity:${userId}:${taskId}`;
      if (data?.practiceActivityId && sessionStorage.getItem(activityKey) === data.practiceActivityId) {
        sessionStorage.removeItem(activityKey);
      }
      await refetch();
    } catch (error) {
      setRetryError(t(speakingCreditMessage(error) ?? 'common.error'));
    } finally {
      setRetrying(false);
    }
  }
  const assessment = speakWiseFromDetails(data?.score?.details);
  const creditMessage = speakingCreditMessage(data?.error);

  if (isPending) return <LoadingState label={t('common.loading')} />;
  if (isError || !data)
    return (
      <ErrorState
        title={t('common.error')}
        retryLabel={t('common.retry')}
        onRetry={() => void refetch()}
      />
    );

  return (
    <div className="flex flex-col gap-6">
      {data.status === 'FAILED' && <div className="flex flex-wrap items-center gap-3 rounded-md border border-line p-4">
        <p className="text-sm">{t(creditMessage ?? (['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(data.error ?? '') ? 'cafp.invalid' : data.error === 'AI_UNAVAILABLE' ? 'cafp.unavailable' : 'assessment.failed'))}</p>
        {!['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(data.error ?? '') && <Button variant="outline" disabled={retrying} onClick={() => void scoreRecording(true)}>{t(creditMessage ? 'credit.retryScore' : 'common.retry')}</Button>}
      </div>}
      <Panel title={i18n.language === 'vi' ? 'Bản ghi câu trả lời' : i18n.language === 'en' ? 'Recorded answer' : '作答錄音'} headerVariant="band">
        {audio ? (
          <RecordingTiming key={audio} source={audio} transcript={data.transcript?.text} />
        ) : (
          <Button onClick={() => void loadAudio()} disabled={loadingAudio}
            icon={<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M3 2v12l10-6z" /></svg>}>
            {t(loadingAudio ? 'common.loading' : 'speak.playback')}
          </Button>
        )}
        {audioError && (
          <p role="alert" className="mt-3 text-sm text-ink-soft">
            {t('progress.audioError')}{' '}
            <Button variant="outline" onClick={() => void loadAudio()} disabled={loadingAudio}>
              {t('common.retry')}
            </Button>
          </p>
        )}
      </Panel>
      {(data.transcript?.provider === 'synthetic' || data.score?.provider === 'synthetic') && (
        <p className="text-sm text-ink-soft">{t('speak.syntheticNotice')}</p>
      )}
      <Panel title={t('speak.transcriptTitle')} headerVariant="band">
        <p className="whitespace-pre-wrap break-words text-ink">
          {data.transcript?.text ?? t('speak.transcriptEmpty')}
        </p>
      </Panel>
      <Panel title={t('speak.tabScore')} headerVariant="band">
        {data.score ? (
          <div className="flex flex-col gap-4">
            <ScoreSummary score={data.score} />
            {!assessment && !data.score.promptVersion.startsWith('speaking-cafp-') && data.score.feedback.map((item, index) => (
              <div key={index}>
                <h3 className="font-medium text-ink">{item.title}</h3>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-soft">
                  {item.body}
                </p>
              </div>
            ))}
            {data.score.sampleAnswer && (
              <div>
                <h3 className="font-medium text-ink">{t('progress.sampleAnswer')}</h3>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">
                  {data.score.sampleAnswer}
                </p>
              </div>
            )}
            <details className="break-words text-base text-ink-soft">
              <summary className="min-h-11 cursor-pointer py-2">{t('speak.tabScore')} · AI</summary>
              {data.score.model} · {data.score.promptVersion}
            </details>
          </div>
        ) : (
          <div className="flex flex-col gap-3"><p role="status" className="text-ink-soft">
            {t(creditMessage ?? (data.status === 'FAILED' ? ['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(data.error ?? '') ? 'cafp.invalid' : data.error === 'AI_UNAVAILABLE' ? 'cafp.unavailable' : 'speak.scoringFailed' : !data.scoreRequested && data.status === 'TRANSCRIBED' ? 'history.ready' : 'speak.scoring'))}
          </p>{data.canRequestScore !== false && data.status === 'TRANSCRIBED' && data.transcript && !data.scoreRequested && <div className="flex flex-col items-start gap-3">
            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input className="mt-1 size-5 shrink-0" type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
              <span>{t('sw.checkTranscript')}<span className="mt-1 block text-sm text-ink-soft">{t('sw.group')}</span></span>
            </label>
            <Button disabled={retrying || !confirmed} onClick={() => void scoreRecording(false)}>{t('sw.request')}</Button>
          </div>}{retryError && <p role="alert" className="text-sm text-danger">{retryError}</p>}</div>
        )}
      </Panel>
      {data.score && assessment?.status !== 'ready' && assessment?.status !== 'retest' && assessment?.status !== 'review' && !assessment?.practice_only && <div className="student-examples"><LearningMaterialsView taskId={taskId} attemptId={attemptId} /></div>}
    </div>
  );
}

export function AttemptPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { t } = useTranslation();
  const locale = useLocale((state) => state.locale);
  const userId = useSession((state) => state.user?.id);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['attempt', userId, attemptId],
    queryFn: () => api.get<AttemptDetail>(`/attempts/${attemptId}`),
    enabled: Boolean(attemptId),
  });

  if (isPending) return <LoadingState label={t('common.loading')} />;
  if (isError || !data)
    return (
      <><h1 className="mb-4 text-2xl font-semibold">{t('nav.progress')}</h1><ErrorState
        title={t('common.error')}
        retryLabel={t('common.retry')}
        onRetry={() => void refetch()}
      /></>
    );

  return (
    <div className="student-attempt flex flex-col gap-6">
      <h1 className="break-words text-2xl font-semibold text-ink">{speakingTaskTitle(data.task.title, locale)} · {t('task.questionNo')} {data.questionIndex + 1}</h1>
      <p className="text-ink-soft">{data.questionPrompt}</p>
      <div className="flex flex-wrap gap-4 text-sm text-ink-soft">
        <Link to="/progress" className="inline-flex min-h-11 items-center rounded-md border border-line px-4 text-brand hover:border-brand">
          {t('common.back')}
        </Link>
        <Link
          to={`/practice/${data.task.id}?question=${data.questionIndex}`}
          className="inline-flex min-h-11 items-center rounded-md bg-brand px-4 text-white hover:bg-brand-hover"
        >
          {t('progress.practiceAgain')}
        </Link>
      </div>
      {data.recordings.length ? (
        data.recordings.map((recording) => <SavedRecording key={recording.id} id={recording.id} taskId={data.task.id} attemptId={data.id} />)
      ) : (
        <EmptyState title={t('speak.notRecorded')} />
      )}
      <div className="student-feedback"><AttemptFeedback attemptId={data.id} /></div>
      <DiscussionHistory attemptId={data.id} />
    </div>
  );
}
