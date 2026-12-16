import { AttemptFeedback } from '../progress/AttemptFeedback';
import '../student-pages.css';
import { speakingCreditMessage } from '../../lib/speakingCreditError';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScoreSummary } from '../progress/ScoreSummary';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import {
  Button,
  EmptyState,
  ErrorState,
  HintStack,
  ModeSplit,
  Panel,
  RecordButton,
  Skeleton,
  SkeletonPanel,
  SupportPanel,
  TimerChip,
  TimerDisplay,
  TranscriptPanel,
  Waveform,
} from '@speakingwise/ui';
import { TASK_TYPE_LABEL, TASK_LABELS, speakingTaskTitle, taskUnits } from '@speakingwise/shared';

import { api } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { useSession } from '../../lib/session';
import {
  getRecording,
  type RecordingStatus,
} from '../../lib/speakingApi.js';
import { useRealtime } from '../../lib/useRealtime.js';
import { QuestionAudioBar } from './QuestionAudioBar.js';
import { TaskContent, type TaskContentShape } from './TaskContent.js';
import { useRecorder } from './useRecorder.js';
import { DynamicDiscussion } from './DynamicDiscussion';
import { RecordingControls } from './RecordingControls.js';
import { LearningMaterialsView } from './LearningMaterials.js';

interface TaskDetail {
  id: string;
  examId: string;
  taskType: keyof typeof TASK_TYPE_LABEL;
  questionNo: string | null;
  title: string;
  prompt: string;
  subtitle: string | null;
  content: TaskContentShape;
  timing: {
    prepareSec?: number;
    answerSec?: number;
    materialReadSec?: number;
    bufferSec?: number;
    partTotalSec?: number;
    questionPlayCount?: number;
    recordingLimit?: number;
  };
  hints: Array<{ level: number; locale: string; text: string }>;
}

type Phase = 'preparing' | 'answering' | 'recorded';

export function SpeakingPage() {
  const { taskId } = useParams<{ taskId: string }>();
  return <SpeakingTask key={taskId} />;
}

function SpeakingTask() {
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { taskId } = useParams<{ taskId: string }>();
  const locale = useLocale((state) => state.locale);

  const [activeIndex, setActiveIndex] = useState(Math.max(0, Number(searchParams.get('question')) || 0));
  const [activeHint, setActiveHint] = useState(-1);
  const [supportTab, setSupportTab] = useState('hints');
  const selectedHintRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (supportTab === 'hints' && activeHint >= 0) {
      selectedHintRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [activeHint, supportTab]);
  const [phase, setPhase] = useState<Phase>('preparing');
  const [prepareLeft, setPrepareLeft] = useState(0);
  const supportStart = useRef<HTMLDivElement>(null);
  const [partLeft, setPartLeft] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [recording, setRecording] = useState<RecordingStatus | null>(null);
  const [configuredLimit, setConfiguredLimit] = useState(3);
  const [limitMessage, setLimitMessage] = useState('');
  const [limitBusy, setLimitBusy] = useState(false);
  const role = useSession((state) => state.user?.role);
  const userId = useSession((state) => state.user?.id);
  const activityKey = `speaking-activity:${userId}:${taskId}`;
  const [practiceActivityId, setActivityId] = useState(() => {
    const id = sessionStorage.getItem(activityKey) ?? crypto.randomUUID();
    sessionStorage.setItem(activityKey, id);
    return id;
  });
  const notesKey = `speaking-notes:${userId}:${taskId}`;
  const [notes, setNotes] = useState(() => { try { return localStorage.getItem(notesKey) ?? ''; } catch { return ''; } });

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['task', taskId, locale],
    queryFn: () => api.get<TaskDetail>(`/exams/tasks/${taskId}?locale=${locale}`),
    placeholderData: keepPreviousData,
    enabled: Boolean(taskId),
  });

  const timing = data?.timing ?? {};
  const prepareTotal = timing.prepareSec ?? 0;
  const answerSec = timing.answerSec ?? 0;
  const partTotalSec = timing.partTotalSec;

  const currentQuestion = data?.content.questions?.[activeIndex];
  const currentSentence = data?.content.sentences?.find(sentence => sentence.index === activeIndex + 1);
  const discussion = data?.taskType === 'IELTS_PART_3';
  const questionAnswerSec = discussion ? 180 : currentQuestion?.answerSec ?? currentSentence?.answerSec ?? answerSec;
  const recorder = useRecorder({
    draftKey: `${userId}:${taskId}:${activeIndex}`,
    maxSeconds: questionAnswerSec || undefined,
    context: taskId ? { taskId, mode: 'PRACTICE', practiceActivityId, questionIndex: discussion ? 0 : activeIndex, notes } : undefined,
  });
  const answerLeft = Math.max(0, questionAnswerSec - recorder.elapsed);
  useEffect(() => { setConfiguredLimit(data?.timing.recordingLimit ?? 3); if (discussion) setActiveIndex(0); }, [data?.id, data?.timing.recordingLimit, discussion]);
  const audioText = data ? taskUnits(data).find((unit) => unit.index === activeIndex)?.prompt ?? data.prompt : null;
  const questionPending =
    Boolean(currentQuestion?.pending) ||
    data?.content.completeness === 'pending' ||
    (data?.taskType === 'DESCRIBE_PICTURE' && !data?.content.imageUrl) ||
    (data?.taskType === 'LISTEN_AND_REPEAT' && (!currentSentence || currentSentence.pending));

  // 準備倒數
  useEffect(() => {
    if (!data) return;

    if (!prepareTotal) {
      setPrepareLeft(0);
      setPhase('answering');
      return;
    }

    setPhase('preparing');
    setPrepareLeft(prepareTotal);

    const timer = window.setInterval(() => {
      setPrepareLeft((current) => {
        if (current <= 1) {
          window.clearInterval(timer);
          setPhase('answering');
          return 0;
        }
        return current - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [data?.id, prepareTotal, activeIndex]);

  // 雅思題型的整段剩餘時間
  useEffect(() => {
    if (!partTotalSec || discussion) {
      setPartLeft(0);
      return;
    }

    setPartLeft(partTotalSec);
    const timer = window.setInterval(() => {
      setPartLeft((current) => (current > 0 ? current - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [partTotalSec, discussion]);

  useEffect(() => {
    if (recorder.status === 'recorded') {
      setPhase('recorded');
    }
  }, [recorder.status]);

  const hintLabels = useMemo(() => [t('speak.hint1'), t('speak.hint2'), t('speak.hint3')], [t]);

  const visibleHints = useMemo(() => {
    if (!data) return [];
    return hintLabels
      .map((_, index) => data.hints.find((hint) => hint.level === index + 1))
      .filter((hint): hint is NonNullable<typeof hint> => Boolean(hint));
  }, [data, hintLabels]);

  // 評分完成時後端會推事件過來
  useRealtime({
    'transcript:ready': (payload) => {
      setRecording((current) =>
        current?.id === payload.recordingId
          ? {
              ...current,
              status: 'TRANSCRIBED',
              transcript: {
                text: payload.text,
                language: 'en',
                segments: payload.segments,
                provider: payload.provider,
              },
            }
          : current,
      );
    },
    'score:ready': (payload) => {
      if (recording?.id !== payload.recordingId) return;
      void getRecording(payload.recordingId)
        .then((result) => {
          setRecording((current) => (current?.id === result.id ? result : current));
          void queryClient.invalidateQueries({ queryKey: ['attempts'] });
        })
        .catch(() => undefined);
    },
    'score:failed': (payload) => {
      if (recording?.id !== payload.recordingId) return;
      const code = payload.message === 'AI_UNAVAILABLE' || speakingCreditMessage(payload.message) ? payload.message : 'SCORING_FAILED';
      setSubmitError(null);
      setRecording(current => current?.id === payload.recordingId ? { ...current, status: 'FAILED', error: code } : current);
      void getRecording(payload.recordingId).then(result => setRecording(current => current?.id === result.id ? result : current)).catch(() => undefined);
    },
  });

  const handleRecord = useCallback(() => {
    if (recorder.status === 'recording' || recorder.status === 'paused') {
      recorder.stop();
    } else {
      setRecording(null);
      setSubmitError(null);
      setPhase('answering');
      void recorder.start();
    }
  }, [recorder]);

  const handleSelectIndex = useCallback(
    (index: number) => {
      if (
        index === activeIndex ||
        submitting ||
        recorder.status === 'recording' || recorder.status === 'paused' ||
        ['requesting','blocked'].includes(recorder.status)
      )
        return;
      setActiveIndex(index);
      setRecording(null);
      setSubmitError(null);
      if (phase !== 'preparing') {
        setPhase('answering');
      }
    },
    [phase, recorder, activeIndex, submitting],
  );

  /** 送出：建立作答 → 上傳錄音 → 等後端評分。 */
  const handleSubmit = useCallback(async () => {
    if (!data || !recorder.blob) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const uploaded = await recorder.submit();
      setRecording(uploaded);
      recorder.discardDraft();
      void queryClient.invalidateQueries({ queryKey: ['attempts'] });
    } catch (caught) {
      setSubmitError(caught instanceof TypeError ? t('recording.syncPending') : caught instanceof Error ? caught.message : t('speak.submitFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [data, activeIndex, notes, recorder, queryClient, t]);
  useEffect(() => { if (recorder.uploaded) { setRecording(recorder.uploaded); void queryClient.invalidateQueries({ queryKey: ['attempts'] }); } }, [recorder.uploaded, queryClient]);
  async function requestScore() {
    if (!recording || submitting) return;
    setSubmitting(true); setSubmitError(null);
    try {
      const retry = recording.status === 'FAILED';
      const result = retry
        ? await api.post<RecordingStatus>(`/recordings/${recording.id}/retry`)
        : await api.post<RecordingStatus>(`/recordings/${recording.id}/score`, { requestId: crypto.randomUUID() });
      setRecording(result);
      if (sessionStorage.getItem(activityKey) === practiceActivityId) {
        const next = crypto.randomUUID();
        sessionStorage.setItem(activityKey, next);
        setActivityId(next);
      }
      setSupportTab('score');
    } catch (error) { setSubmitError(t(speakingCreditMessage(error) ?? 'security.failed')); }
    finally { setSubmitting(false); }
  }

  // 送出後定期確認評分狀態，逐字稿與評分是分開產生的，要等到評分也回來
  useEffect(() => {
    if (!recording?.id) return;
    if (recording.score || recording.status === 'FAILED' || (recording.status === 'TRANSCRIBED' && !recording.scoreRequested)) return;

    let cancelled = false;
    const timer = window.setInterval(() => {
      void getRecording(recording.id)
        .then((result) => {
          if (cancelled) return;
          setRecording(result);
          if (result.score || result.status === 'FAILED')
            void queryClient.invalidateQueries({ queryKey: ['attempts'] });
        })
        .catch(() => undefined);
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [recording?.id, recording?.score, recording?.status, recording?.scoreRequested, queryClient]);

  if (isPending) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-8 w-52" />
        <div className="grid gap-5 lg:grid-cols-2">
          <SkeletonPanel rows={6} />
          <SkeletonPanel rows={6} />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <><h1 className="mb-4 text-2xl font-semibold">{t('nav.practice')}</h1><ErrorState
        title={t('common.error')}
        retryLabel={t('common.retry')}
        onRetry={() => void refetch()}
      /></>
    );
  }

  const answered = recorder.status === 'recorded';
  const showPrepare = phase === 'preparing' && prepareTotal > 0;
  const submitted = recording !== null;
  const phases = [
    { key: 'prepare', label: locale === 'en' ? 'Prepare' : locale === 'vi' ? 'Chuẩn bị' : '準備' },
    { key: 'record', label: locale === 'en' ? 'Record' : locale === 'vi' ? 'Ghi âm' : '錄音' },
    { key: 'submit', label: locale === 'en' ? 'Submit' : locale === 'vi' ? 'Nộp bài' : '送出' },
  ];
  const currentPhase = submitted || recorder.uploaded ? 3 : answered ? 2 : showPrepare || questionPending ? 0 : 1;
  const recorderStatus = (
    <p role="status" className="text-sm font-medium text-ink">
      {recorder.status === 'recording' ? t('speak.recording')
        : recorder.status === 'paused' ? t('recording.paused')
        : recorder.status === 'requesting' ? t('recording.requesting')
        : submitted || recorder.uploaded ? t('speak.submitted')
        : answered ? t(recorder.syncing ? 'speak.recorded' : 'recording.unsent')
        : showPrepare || questionPending || recorder.status !== 'idle' ? null
        : t(recorder.quota?.remaining === 0 ? 'recording.exhausted' : 'speak.micReady')}
    </p>
  );
  const creditMessage = speakingCreditMessage(recording?.error);
  const scored = recording?.score !== null && recording?.score !== undefined;
  const pendingScoreLabel = recording?.scoreRequested ? 'speak.scoring'
    : recording?.status === 'TRANSCRIBED' ? 'history.ready' : 'history.transcribing';
  const feedbackStatus = recording?.status === 'FAILED'
    ? creditMessage ?? (['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(recording.error ?? '') ? 'cafp.invalid' : 'cafp.unavailable')
    : scored ? 'speak.scored'
    : submitted ? pendingScoreLabel
    : answered ? (recorder.syncing ? 'recording.saving' : 'recording.unsent')
    : 'speak.aiLocked';
  const isSynthetic =
    recording?.transcript?.provider === 'synthetic' || recording?.score?.provider === 'synthetic';

  const title = speakingTaskTitle(data.title, locale);
  const typeLabel = TASK_LABELS[locale][data.taskType];
  const examBadge = data.questionNo && <span className="text-sm text-ink-soft">{t('task.questionNo')} {data.questionNo}</span>;
  const canReview = answered && !['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(recorder.run?.reason ?? recording?.error ?? '');
  const activeTab = canReview ? supportTab : 'hints';
  const preparationNote = locale === 'en' ? 'Read the task now. You can record when the countdown ends.'
    : locale === 'vi' ? 'Đọc đề trong lúc chuẩn bị. Có thể ghi âm khi hết thời gian chuẩn bị.'
    : '請先閱讀題目。倒數結束後即可錄音。';

  const timerChips = [
    {
      key: 'speak.answerTime',
      elapsed: questionAnswerSec - answerLeft,
      total: questionAnswerSec,
      show: !showPrepare && questionAnswerSec > 0,
    },
    {
      key: 'speak.readTime',
      seconds: timing.materialReadSec,
      show: Boolean(timing.materialReadSec),
    },
    { key: 'speak.bufferTime', seconds: timing.bufferSec, show: Boolean(timing.bufferSec) },
    { key: 'speak.partRemaining', seconds: partLeft, show: Boolean(partTotalSec) && !discussion },
  ].filter((chip) => chip.show);
  const questionAudioBar = <QuestionAudioBar key={activeIndex} text={audioText} audioUrl={data.content.audio?.find((item) => item.index === activeIndex)?.url} playCount={null}
    disabled={questionPending || (!discussion && ['recording', 'paused'].includes(recorder.status))}
    beforePlay={discussion && ['recording', 'paused'].includes(recorder.status) ? () => recorder.setTurn('EXAMINER') : undefined}
    playbackActive={discussion && recorder.run?.role === 'EXAMINER'}
    onPlaybackEnd={discussion && recorder.run?.role === 'EXAMINER' ? () => { void recorder.setTurn('WAITING'); } : undefined} />;

  const submissionActions = !answered && !submitted && !submitError ? (
    <p className="text-sm text-ink-soft">{t('history.autoSave')}</p>
  ) : (
        <div className="student-submit flex flex-wrap items-center justify-end gap-3 border-t border-line pt-3">
          {submitError && (
            <p role="alert" className="mr-auto text-sm text-danger">
              {submitError}
            </p>
          )}
          {submitted && recording?.status === 'FAILED' && ['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(recording.error ?? '') && <p role="status" className="mr-auto text-sm text-ink-soft">{t('cafp.invalid')}</p>}
          {submitted && recording?.status === 'FAILED' && !['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(recording.error ?? '') && (
            <span role="alert" className="mr-auto text-sm text-danger">{t(creditMessage ?? (recording.error === 'AI_UNAVAILABLE' ? 'cafp.unavailable' : 'speak.scoringFailed'))}</span>
          )}
          {submitted && !scored && recording?.status !== 'FAILED' && (
            <span role="status" className="mr-auto text-sm text-ink-soft">
              {t(pendingScoreLabel)}
            </span>
          )}
          {scored && <span role="status" className="mr-auto text-sm text-brand">{t('speak.scored')}</span>}
          {!submitted && answered && !recorder.syncing && <Button
            className="max-sm:w-full"
            onClick={handleSubmit}
            disabled={submitting}
          >
            {submitting ? t('speak.submitting') : submitError || recorder.error ? t('recording.retryUpload') : t('speak.submit')}
          </Button>}
          {submitted && !recording.score && ((recording.status === 'TRANSCRIBED' && !recording.scoreRequested) || (recording.status === 'FAILED' && !['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(recording.error ?? ''))) && (
            <Button className="max-sm:w-full" disabled={submitting || recorder.syncing} onClick={() => void requestScore()}>
              {recording.status === 'FAILED' ? t('credit.retryScore') : t('history.requestScore')}
            </Button>
          )}
        </div>
  );

  const promptBody = (
    <TaskContent
      taskType={data.taskType}
      content={data.content}
      prompt={data.prompt}
      activeIndex={activeIndex}
      notes={notes}
      onNotesChange={(value) => { setNotes(value); try { localStorage.setItem(notesKey, value); } catch { /* Keep the current notes available when storage is full. */ } }}
      onSelectIndex={handleSelectIndex}
      selectionDisabled={submitting || recorder.status === 'recording' || recorder.status === 'paused' || ['requesting', 'blocked'].includes(recorder.status)}
    />
  );
  const promptContent = discussion && recorder.run ? (
    <details>
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-brand">
        {locale === 'en' ? 'Review the original question' : locale === 'vi' ? 'Xem lại câu hỏi ban đầu' : '查看原始題目'}
      </summary>
      {promptBody}
    </details>
  ) : promptBody;

  const examSide = (
    <Panel
      title={locale === 'en' ? 'Timed response' : locale === 'vi' ? 'Trả lời có thời gian' : '模擬作答'}
      headerVariant="band"
      aside={examBadge}
    >
      <div className="flex flex-col gap-4">
        {timerChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-slate-050 px-4 py-3">
            {timerChips.map((chip, index) => (
              <span key={chip.key} className="flex items-center gap-4">
                {index > 0 && <span aria-hidden="true" className="h-5 w-px bg-line" />}
                <TimerChip
                  label={t(chip.key)}
                  seconds={chip.seconds}
                  elapsed={chip.elapsed}
                  total={chip.total}
                />
              </span>
            ))}
          </div>
        )}

        {promptContent}

        <div className="flex flex-col items-center gap-4 rounded-lg border border-line px-4 py-6 empty:hidden">
          {!showPrepare && (
            <>
              {!answered && <RecordButton
                variant="pill"
                label={t(recorder.status === 'recording' || recorder.status === 'paused' ? 'speak.stop' : 'speak.record')}
                state={
                  recorder.status === 'recording' ? 'recording' : 'idle'
                }
                onClick={handleRecord}
                disabled={
                  showPrepare || questionPending || submitting || recorder.syncing || ['requesting','blocked'].includes(recorder.status) || Boolean(recorder.quota?.remaining === 0 && !['recording', 'paused', 'suspended'].includes(recorder.status))
                }
              />}
              {recorderStatus}
            </>
          )}
        </div>

        <RecordingControls recorder={recorder} discussion={discussion} />
        {recorder.error && (
          <p role="alert" className="rounded-md bg-danger-light px-3 py-2 text-sm text-danger">
            {recorder.error}
          </p>
        )}

        {submissionActions}
      </div>
    </Panel>
  );

  const supportPanel = (
    <details className="aew-aids" open={answered}>
      <summary>{locale === 'en' ? 'Hints and AI feedback' : locale === 'vi' ? 'Gợi ý và phản hồi của AI' : '提示與 AI 回饋'}</summary>
      <SupportPanel
        title={t('speak.supportTitle')}
        tabs={canReview ? [
          { key: 'hints', label: t('speak.tabHints') },
          { key: 'advice', label: t('speak.tabAdvice') },
          { key: 'score', label: t('speak.tabScore') },
        ] : [{ key: 'hints', label: t('speak.tabHints') }]}
        activeTab={activeTab}
        onTabChange={(next) => {
          setSupportTab(next);
          requestAnimationFrame(() => supportStart.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
        }}
        footer={
          answered ? undefined : (
            <span className="inline-flex items-center gap-1.5">{t('speak.aiLocked')}</span>
          )
        }
      >
        {activeTab === 'hints' && <div className="mb-3 flex flex-col gap-3">
          <span className="text-sm text-ink-soft">{t('speak.answerHint')}</span>
          <HintStack
            hintLabels={hintLabels}
            activeHint={activeHint}
            onSelectHint={(index) => setActiveHint(activeHint === index ? -1 : index)}
            className="grid! grid-cols-3 sm:flex! sm:self-start"
          />
        </div>}
        {activeTab === 'hints' && activeHint >= 0 &&
          (visibleHints.some(hint => hint.level === activeHint + 1) ? (
            <ul ref={selectedHintRef} aria-live="polite" className="flex scroll-mb-4 flex-col gap-2">
              {visibleHints.filter(hint => hint.level === activeHint + 1).map((hint) => (
                <li
                  key={`${hint.level}-${hint.locale}`}
                  className="rounded-md bg-brand-lighter px-3 py-2 text-sm text-ink"
                >
                  <span className="font-medium text-brand">
                    {t('task.hintLevel', { level: hint.level })}
                  </span>{' '}
                  {hint.text}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={t('common.empty')} />
          ))}

        {activeTab === 'advice' && Boolean(recording?.score?.feedback.length) && recording?.score && (
            <ul className="flex flex-col gap-2">
              {recording.score.feedback.map((item, index) => (
                <li
                  key={index}
                  className="rounded-md bg-brand-lighter px-3 py-2 text-sm text-ink"
                >
                  <p className="font-medium">{item.title}</p>
                  <p className="mt-1">{item.body}</p>
                </li>
              ))}
            </ul>
          )}
        {canReview && submitted && recorder.run?.attemptId ? (
          <div hidden={activeTab !== 'advice'}>
            <AttemptFeedback key={recorder.run.attemptId} attemptId={recorder.run.attemptId} practice={false} adviceOnly />
          </div>
        ) : activeTab === 'advice' && !recording?.score && <p role="status">{t(feedbackStatus)}</p>}
        {activeTab === 'score' &&
          (recording?.score ? (
            <div className="flex flex-col gap-3">
              <ScoreSummary score={recording.score} />
              {isSynthetic && (
                <p className="rounded-md bg-slate-050 px-3 py-2 text-xs text-ink-soft">
                  {t('speak.syntheticNotice')}
                </p>
              )}
              <details className="break-words text-sm text-ink-soft">
                <summary className="min-h-11 cursor-pointer py-3">{locale === 'en' ? 'Scoring model and version' : locale === 'vi' ? 'Mô hình và phiên bản chấm điểm' : '評分模型與版本'}</summary>
                {recording.score.model} · {recording.score.promptVersion}
              </details>
            </div>
          ) : (
            <p className="rounded-md bg-slate-050 px-3 py-3 text-sm text-ink-soft">
              {t(feedbackStatus)}
            </p>
          ))}
      </SupportPanel>
    </details>
  );

  const practiceSide = (
    <Panel
      title={t('speak.practice')}
      headerVariant="band"
      aside={examBadge}
    >
      <div className="flex flex-col gap-4">
        {promptContent}
        {!discussion && questionAudioBar}
        {(data.content.audio?.find((item) => item.index === activeIndex)?.segments?.length ?? 0) > 1 && <details><summary className="cursor-pointer py-2 text-sm text-brand">{t('speak.segments')}</summary><div className="mt-2 flex flex-col gap-2">{data.content.audio?.find((item) => item.index === activeIndex)?.segments?.map((segment) => <QuestionAudioBar key={segment.url} text={segment.text} audioUrl={segment.url} playCount={null} />)}</div></details>}

        <div className={discussion ? 'order-first' : undefined}>
          <ol className="aew-phases" aria-label={locale === 'en' ? 'Progress' : locale === 'vi' ? 'Tiến độ' : '作答進度'}>
            {phases.map(({ key, label }, index) => (
              <li key={key} aria-current={index === currentPhase ? 'step' : undefined}
                data-state={index < currentPhase ? 'done' : index === currentPhase ? 'current' : 'todo'}>
                {label}
              </li>
            ))}
          </ol>
          <div className="aew-recorder rounded-lg border border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {recorderStatus}
              {!showPrepare && !answered && questionAnswerSec > 0 && (
                <TimerDisplay
                  elapsed={questionAnswerSec - answerLeft}
                  total={questionAnswerSec}
                  className="text-xl"
                />
              )}
            </div>

            {!showPrepare && recorder.status !== 'paused' && <Waveform
              analyser={recorder.analyser}
              audioBuffer={recorder.audioBuffer}
              height={96}
              idle={recorder.status === 'idle'}
              className="mt-2"
            />}

            <div className={showPrepare ? 'flex flex-wrap items-center gap-2' : 'mt-4 flex flex-wrap items-center gap-2'}>
              {!answered && <RecordButton
                variant="pill"
                className="justify-center max-sm:w-full"
                label={t(recorder.status === 'recording' || recorder.status === 'paused' ? 'speak.stop' : 'speak.record')}
                state={recorder.status === 'recording' ? 'recording' : 'idle'}
                onClick={handleRecord}
                disabled={
                  showPrepare || questionPending || submitting || recorder.syncing || ['requesting','blocked'].includes(recorder.status) || Boolean(recorder.quota?.remaining === 0 && !['recording', 'paused', 'suspended'].includes(recorder.status))
                }
              />}
              {answered && (
                <>
                  {recorder.url && (
                    <audio controls src={recorder.url} className="h-11 w-full min-w-0 sm:min-w-48 sm:flex-1" />
                  )}
                  <Button
                    className="max-sm:w-full"
                    disabled={submitting || recorder.syncing || recorder.quota?.remaining === 0 || (!submitted && recorder.run?.status !== 'INTERRUPTED')}
                    onClick={() => {
                      if (!window.confirm(locale === 'en' ? 'Start a new recording for this question?' : locale === 'vi' ? 'Ghi âm lại câu này?' : '要重新錄製這一題嗎？')) return;
                      setSupportTab('hints');
                      recorder.reset();
                      setRecording(null);
                      setSubmitError(null);
                      setPhase('answering');
                    }}
                  >
                    {t('speak.rerecord')}
                  </Button>
                  {recorder.quota?.remaining === 0
                    ? <p className="w-full text-sm text-ink">{t('recording.exhausted')}</p>
                    : !submitted && recorder.run?.status !== 'INTERRUPTED' && <p className="w-full text-sm text-ink">{t(recorder.syncing ? 'recording.saving' : 'history.autoSave')}</p>}
                </>
              )}
            </div>

            {recorder.restored && (
              <p className="mt-3 rounded-md bg-brand-lighter px-3 py-2 text-xs text-brand">
                {t('speak.draftRestored')}
              </p>
            )}
          </div>
        </div>

        <RecordingControls recorder={recorder} discussion={discussion} />
        {recorder.error && <p role="alert" className="text-sm text-danger">{recorder.error}</p>}
        {submissionActions}
        {!answered && <div ref={supportStart} className="scroll-mt-20">{supportPanel}</div>}
        {answered && <TranscriptPanel title={t('speak.transcriptTitle')}>
          {recording?.transcript ? (
            <p className="whitespace-pre-wrap rounded-md bg-slate-050 px-3 py-3 text-sm text-ink">
              {recording.transcript.text}
            </p>
          ) : (
            <p className="rounded-md bg-slate-050 px-3 py-3 text-sm text-ink-soft">
              {t('speak.transcriptEmpty')}
            </p>
          )}
        </TranscriptPanel>}
      </div>
    </Panel>
  );

  return (
    <div className="student-response flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-ink">{title}</h1>
        {!title.toLocaleLowerCase().includes(typeLabel.toLocaleLowerCase()) && (
          <span className="rounded-full bg-brand-light px-3 py-1 text-sm text-brand">
            {typeLabel}
          </span>
        )}
      </div>

      {showPrepare && <div className="student-preparation flex flex-wrap items-center gap-3 rounded-md bg-brand-lighter px-4 py-3">
        <strong role="timer" aria-live="off" className="tabular text-lg text-brand">{t('speak.prepareTime')} {prepareLeft}s</strong>
        <span>{preparationNote}</span>
      </div>}
      <ModeSplit
        beforePanel={discussion ? <DynamicDiscussion recorder={recorder} /> : undefined}
        singlePanel
        modeLabel={locale === 'en' ? 'Answer mode' : locale === 'vi' ? 'Chế độ trả lời' : '作答模式'}
        disabled={recorder.status === 'recording' || submitting || recorder.syncing}
        examLabel={locale === 'en' ? 'Timed response' : locale === 'vi' ? 'Trả lời có thời gian' : '模擬作答'}
        practiceLabel={t('speak.practice')}
        exam={examSide}
        practice={practiceSide}
      />
      {answered && <div ref={supportStart} className="scroll-mt-20">{supportPanel}</div>}
      {submitted && recorder.run?.attemptId && <div className="student-examples"><LearningMaterialsView taskId={data.id} attemptId={recorder.run.attemptId} /></div>}
      {role === 'ADMIN' && <Panel title={t('recording.limit')} headerVariant="band">
        <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setLimitBusy(true); setLimitMessage(''); void api.patch(`/recording-runs/tasks/${data.id}/limit`, { recordingLimit: configuredLimit }).then(async () => { await refetch(); setLimitMessage(t('recording.limitSaved')); }).catch(() => setLimitMessage(t('common.error'))).finally(() => setLimitBusy(false)); }}>
          <label className="flex flex-col gap-2 text-sm" htmlFor="practice-recording-limit">{t('recording.limit')}<input id="practice-recording-limit" type="number" min={1} max={20} required className="min-h-11 w-28 rounded-md border border-line px-3" value={configuredLimit} onChange={event => setConfiguredLimit(Number(event.target.value))} /></label>
          <Button type="submit" disabled={limitBusy}>{t('recording.saveLimit')}</Button>
          {limitMessage && <p role="status" className="text-sm text-ink-soft">{limitMessage}</p>}
        </form>
      </Panel>}

      <Link
        to="/practice"
        className="inline-flex min-h-11 items-center self-start gap-2 rounded-md border border-line px-4 font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span aria-hidden="true">←</span>{t('common.back')}
      </Link>
    </div>
  );
}
