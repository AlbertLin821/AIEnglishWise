import { speakingCreditMessage } from '../../lib/speakingCreditError';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';

import { api } from '../../lib/api';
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

function SavedRecording({ id }: { id: string }) {
  const { t } = useTranslation();
  const userId = useSession((state) => state.user?.id);
  const [audio, setAudio] = useState<string | null>(null);
  const [audioError, setAudioError] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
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
      else await api.post(`/recordings/${id}/score`, { requestId: crypto.randomUUID() });
      await refetch();
    } catch (error) {
      setRetryError(t(speakingCreditMessage(error) ?? 'common.error'));
    } finally {
      setRetrying(false);
    }
  }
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
      <Panel title={t('speak.playback')} headerVariant="band">
        {audio ? (
          <audio controls src={audio} className="h-11 w-full" onError={() => setAudioError(true)} />
        ) : (
          <Button variant="outline" onClick={() => void loadAudio()} disabled={loadingAudio}>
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
            {!data.score.promptVersion.startsWith('speaking-cafp-') && data.score.feedback.map((item, index) => (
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
            <p className="break-words text-xs text-ink-soft">
              {data.score.model} · {data.score.promptVersion}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3"><p role="status" className="text-ink-soft">
            {t(creditMessage ?? (data.status === 'FAILED' ? ['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(data.error ?? '') ? 'cafp.invalid' : data.error === 'AI_UNAVAILABLE' ? 'cafp.unavailable' : 'speak.scoringFailed' : !data.scoreRequested && data.status === 'TRANSCRIBED' ? 'history.ready' : 'speak.scoring'))}
          </p>{data.canRequestScore !== false && data.status !== 'FAILED' && !data.scoreRequested && <div><Button disabled={retrying} onClick={() => void scoreRecording(false)}>{t('history.requestScore')}</Button></div>}{retryError && <p role="alert" className="text-sm text-danger">{retryError}</p>}</div>
        )}
      </Panel>
    </div>
  );
}

export function AttemptPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { t } = useTranslation();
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
    <div className="flex flex-col gap-6">
      <h1 className="break-words text-2xl font-semibold text-ink">{data.task.title} · {data.questionIndex + 1}</h1>
      <p className="text-ink-soft">{data.questionPrompt}</p>
      <div className="flex flex-wrap gap-4 text-sm text-ink-soft">
        <Link to="/progress" className="inline-flex min-h-11 items-center underline">
          {t('common.back')}
        </Link>
        <Link
          to={`/practice/${data.task.id}?question=${data.questionIndex}`}
          className="inline-flex min-h-11 items-center underline"
        >
          {t('progress.practiceAgain')}
        </Link>
      </div>
      {data.recordings.length ? (
        data.recordings.map((recording) => <SavedRecording key={recording.id} id={recording.id} />)
      ) : (
        <EmptyState title={t('speak.notRecorded')} />
      )}
      <LearningMaterialsView taskId={data.task.id} attemptId={data.id} />
      <AttemptFeedback attemptId={data.id} practice={data.mode === 'PRACTICE'} />
      <DiscussionHistory attemptId={data.id} />
    </div>
  );
}
