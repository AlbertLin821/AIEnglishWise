import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { examsApi, getServerOrigin, writingApi } from '../../api';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';
import { useConfirm } from '../../components/ConfirmProvider';
import ExamQuestionNavButtons from '../../components/ExamQuestionNavButtons';
import ExamProgressBar from '../../components/ExamProgressBar';
import QuestionRichContent from '../../components/QuestionRichContent';
import WritingExamWorkspace from '../../components/WritingExamWorkspace';
import { useWritingTaskTelemetry } from '../../hooks/useWritingTaskTelemetry';
import { isWritingQuestionType, writingPlaceholderI18nKey } from '../../utils/writingQuestionMeta';
import { computeClientWordDiff } from '../../utils/writingTextDiff';
import { emailAnswerBody } from '../../utils/emailAnswerFormat';
import { isAiFeedbackOutdated } from '../../utils/aiFeedbackStaleness';
import { countAnsweredQuestions, practiceLastQuestionStorageKey } from '../../utils/examTypeInstructions';

type RevisionState = {
  limit: number;
  used: number;
  pending: boolean;
  scoreLimit: number;
  scoreUsed: number;
  scorePending: boolean;
  history: { id: number; requestId: string; round: number; feedback: string; inputContent: string; aiUsageLogId?: number; adopted?: boolean }[];
};

interface Question {
  id: number;
  type: string;
  content?: string;
  contentHtml?: string;
  contentJson?: unknown;
  imageUrl?: string;
  imageAlt?: string;
  options?: unknown[];
  orderNum: number;
  word1?: string;
  word2?: string;
}

function isChoiceQuestion(type: string | undefined): boolean {
  return type === 'multiple_choice' || type === 'multiple_selection';
}

function countEnglishWords(input: string): number {
  const text = emailAnswerBody(String(input || ''));
  const matches = text.trim().match(/[A-Za-z]+(?:[-'][A-Za-z]+)*/g);
  return matches ? matches.length : 0;
}

function getQuestionImageSrc(url?: string): string {
  if (!url) return '';
  return /^https?:\/\//i.test(url) ? url : `${getServerOrigin()}${url}`;
}

function formatOptionText(option: unknown, fallbackLabel: string): string {
  if (option && typeof option === 'object') {
    const item = option as { label?: unknown; text?: unknown };
    const label = item.label != null ? String(item.label) : fallbackLabel;
    const text = item.text != null ? String(item.text) : '';
    return text ? `${label}. ${text}` : label;
  }
  return `${fallbackLabel}. ${String(option ?? '')}`;
}

const WritingPracticeRoom: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { t, locale } = useStudentLocale();
  const confirm = useConfirm();
  const student = JSON.parse(localStorage.getItem('student') || '{}');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [session, setSession] = useState<any>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answersByQuestionId, setAnswersByQuestionId] = useState<Record<number, string>>({});
  const [userAnswer, setUserAnswer] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const aiRequestInFlight = useRef(false);
  const [revisionStates, setRevisionStates] = useState<Record<number, RevisionState>>({});
  const [submitting, setSubmitting] = useState(false);
  const [revisionFeedback, setRevisionFeedback] = useState<string | null>(null);
  const [scoreFeedback, setScoreFeedback] = useState<string | null>(null);
  const [revisionFeedbackAnswer, setRevisionFeedbackAnswer] = useState<string | null>(null);
  const [scoreFeedbackAnswer, setScoreFeedbackAnswer] = useState<string | null>(null);
  const [revisionAiUsageLogId, setRevisionAiUsageLogId] = useState<number | undefined>();
  const [scoreAiUsageLogId, setScoreAiUsageLogId] = useState<number | undefined>();

  const promptZoneRef = useRef<HTMLElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const questionEnteredAtRef = useRef(Date.now());
  const draftBeforeAiRef = useRef<string>('');
  const activeQuestionIdRef = useRef<number | null>(null);

  const q = questions[currentIdx];
  const isWriting = isWritingQuestionType(q?.type);
  const revisionState = q ? revisionStates[q.id] : undefined;
  const revisionFeedbackOutdated = isAiFeedbackOutdated(revisionFeedback, revisionFeedbackAnswer, userAnswer);
  const scoreFeedbackOutdated = isAiFeedbackOutdated(scoreFeedback, scoreFeedbackAnswer, userAnswer);
  const telemetry = useWritingTaskTelemetry({
    sessionId: session?.id,
    questionId: isWriting ? q?.id : undefined,
    questionType: isWriting ? q?.type : undefined,
    orderNum: isWriting ? q?.orderNum : undefined,
    promptZoneRef,
  });

  const persistAnswer = useCallback(
    async (questionId: number, content: string, questionType?: string) => {
      if (!session?.id) return;
      const segmentSeconds = Math.max(0, Math.round((Date.now() - questionEnteredAtRef.current) / 1000));
      setSaveStatus(t('exam.saving'));
      try {
        await examsApi.submitAnswer(session.id, questionId, content, {
          wordCount: countEnglishWords(content),
          writingDurationSeconds: isWritingQuestionType(questionType) ? segmentSeconds : undefined,
          timeSpentSeconds: segmentSeconds > 0 ? segmentSeconds : undefined,
        });
        questionEnteredAtRef.current = Date.now();
        setSaveStatus(t('exam.saved'));
      } catch {
        setSaveStatus(t('exam.unsaved'));
      }
    },
    [session?.id, t],
  );

  useEffect(() => {
    if (!student?.id) {
      navigate('/student/login');
      return;
    }
    if (!examId) {
      navigate('/student/exams');
      return;
    }

    const boot = async () => {
      try {
        const res = await examsApi.startPractice(Number(examId));
        const loadedQuestions = res.data.questions ?? [];
        setSession(res.data.session);
        setQuestions(loadedQuestions);
        const initial: Record<number, string> = {};
        for (const answer of res.data.session?.answers ?? []) {
          if (answer.questionId) {
            initial[answer.questionId] = String(answer.content ?? '');
          }
        }
        setAnswersByQuestionId(initial);
        const storageKey = practiceLastQuestionStorageKey(student.id, Number(examId));
        const savedIdx = Number(localStorage.getItem(storageKey));
        if (Number.isInteger(savedIdx) && savedIdx >= 0 && savedIdx < loadedQuestions.length) {
          setCurrentIdx(savedIdx);
        }
      } catch (err: unknown) {
        const ax = err as { response?: { data?: { message?: unknown } } };
        const message = ax.response?.data?.message;
        const text = typeof message === 'string' ? message : '';
        if (text.includes('已送出') || text.includes('成績')) {
          navigate(`/student/result/${examId}`, { replace: true });
          return;
        }
        setError(t('practice.loadError'));
      } finally {
        setLoading(false);
      }
    };
    void boot();
  }, [examId, navigate, student?.id, t]);

  useEffect(() => {
    if (!student?.id || !examId || questions.length === 0) return;
    localStorage.setItem(practiceLastQuestionStorageKey(student.id, Number(examId)), String(currentIdx));
  }, [currentIdx, examId, questions.length, student?.id]);

  useEffect(() => {
    const questionId = q?.id;
    if (!questionId) {
      activeQuestionIdRef.current = null;
      setUserAnswer('');
      return;
    }
    const questionChanged = activeQuestionIdRef.current !== questionId;
    activeQuestionIdRef.current = questionId;
    setUserAnswer(answersByQuestionId[questionId] ?? '');
    if (questionChanged) {
      setRevisionFeedback(null);
      setScoreFeedback(null);
      setRevisionFeedbackAnswer(null);
      setScoreFeedbackAnswer(null);
      setRevisionAiUsageLogId(undefined);
      setScoreAiUsageLogId(undefined);
      draftBeforeAiRef.current = '';
      questionEnteredAtRef.current = Date.now();
      setSaveStatus('');
    }
  }, [currentIdx, q?.id, answersByQuestionId]);

  const refreshRevisionState = useCallback(async (questionId: number) => {
    if (!session?.id) return;
    const response = await writingApi.revisionState(session.id, questionId);
    setRevisionStates((current) => ({ ...current, [questionId]: response.data }));
    const requestKey = `ai-revision-request:${session.id}:${questionId}`;
    try {
      const cached = JSON.parse(sessionStorage.getItem(requestKey) || 'null');
      if (response.data.history.some((entry: { requestId: string }) => entry.requestId === cached?.requestId)) {
        sessionStorage.removeItem(requestKey);
      }
    } catch { sessionStorage.removeItem(requestKey); }
    return response.data as RevisionState;
  }, [session?.id]);

  useEffect(() => {
    if (!session?.id || !q?.id || !isWriting) return;
    let cancelled = false;
    const questionId = q.id;
    const refresh = async () => {
      try {
        const state = await refreshRevisionState(questionId);
        if (cancelled || !state) return;
        const latest = state.history[state.history.length - 1];
        if (latest) {
          setRevisionFeedback(latest.feedback);
          setRevisionFeedbackAnswer(latest.inputContent);
          setRevisionAiUsageLogId(latest.aiUsageLogId);
        }
      } catch { /* The server remains authoritative; initial state disables new requests. */ }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [session?.id, q?.id, isWriting, refreshRevisionState]);

  const scheduleSave = useCallback(
    (questionId: number, content: string) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void persistAnswer(questionId, content);
      }, 700);
    },
    [persistAnswer],
  );

  const updateAnswer = (next: string) => {
    setUserAnswer(next);
    if (!q?.id) return;
    setAnswersByQuestionId((prev) => ({ ...prev, [q.id]: next }));
    scheduleSave(q.id, next);
  };

  const handleWritingChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    updateAnswer(next);
    if (next.trim()) {
      telemetry.recordFirstTyping(countEnglishWords(next));
    }
    telemetry.recordRevisionEdit(next);
  };

  const handleSelectionChange = (val: string, multi: boolean) => {
    if (multi) {
      const current = userAnswer ? userAnswer.split(',') : [];
      const updated = current.includes(val) ? current.filter((v) => v !== val) : [...current, val];
      updateAnswer(updated.sort().join(','));
      return;
    }
    updateAnswer(val);
  };

  const handleAiRevision = async () => {
    if (!session?.id || !q?.id || !userAnswer.trim() || aiRequestInFlight.current ||
        !revisionState || revisionState.pending || revisionState.used >= revisionState.limit) return;
    aiRequestInFlight.current = true;
    setAiBusy(true);
    const questionId = q.id;
    const content = userAnswer;
    const requestKey = `ai-revision-request:${session.id}:${questionId}`;
    let requestId = crypto.randomUUID();
    try {
      const previous = JSON.parse(sessionStorage.getItem(requestKey) || 'null');
      if (previous?.content === content && previous?.requestId) requestId = previous.requestId;
    } catch { /* Invalid cached requests are replaced. */ }
    sessionStorage.setItem(requestKey, JSON.stringify({ requestId, content }));
    draftBeforeAiRef.current = content;
    telemetry.recordAiRevisionSubmit({ wordCount: countEnglishWords(content), contentLength: content.length, content });
    try {
      const res = await writingApi.aiRevision(session.id, questionId, content, requestId);
      if (res.data.status === 'succeeded') {
        sessionStorage.removeItem(requestKey);
        if (activeQuestionIdRef.current === questionId) {
          setRevisionFeedback(res.data.feedback);
          setRevisionFeedbackAnswer(content);
          setRevisionAiUsageLogId(res.data.aiUsageLogId);
          telemetry.beginRevisionTracking(content);
          telemetry.openRevisionFeedback(res.data.aiUsageLogId);
        }
      }
    } catch (error: unknown) {
      const response = (error as { response?: { status?: number; data?: { message?: string } } }).response;
      if (response) sessionStorage.removeItem(requestKey);
      if (activeQuestionIdRef.current === questionId) setSaveStatus(response?.status === 503 ? t('practice.aiUnavailableRetry') : response?.data?.message || t('practice.aiError'));
    } finally {
      try { await refreshRevisionState(questionId); } catch { /* Retry on the next state refresh. */ }
      aiRequestInFlight.current = false;
      setAiBusy(false);
    }
  };

  const handleAiScore = async () => {
    if (!session?.id || !q?.id || !userAnswer.trim() || !revisionState || revisionState.scorePending || revisionState.scoreUsed >= revisionState.scoreLimit) return;
    setAiBusy(true);
    try {
      const res = await writingApi.aiScore(session.id, q.id, userAnswer);
      setScoreFeedback(res.data.aiFeedback);
      setScoreFeedbackAnswer(userAnswer);
      setScoreAiUsageLogId(res.data.aiUsageLogId);
      const draftText = draftBeforeAiRef.current || userAnswer;
      const diff = computeClientWordDiff(draftText, userAnswer);
      telemetry.recordAiScoreSubmit({
        wordCount: countEnglishWords(userAnswer),
        aiUsageLogId: res.data.aiUsageLogId,
        content: userAnswer,
        revisionCountAfterAi: telemetry.getRevisionCountAfterAi(),
        changedWordsCount: diff.changedWordsCount,
        addedWordsCount: diff.addedWordsCount,
        deletedWordsCount: diff.deletedWordsCount,
        wordCountChange: diff.wordCountChange,
        sentenceCountChange: diff.sentenceCountChange,
        revisionDistance: diff.revisionDistance,
        draft1WordCount: diff.draftWordCount,
        rubricSubscores: res.data.rubricSubscores ?? undefined,
      });
    } catch (error: unknown) {
      const response = (error as { response?: { status?: number; data?: { message?: string } } }).response;
      setSaveStatus(response?.status === 503 ? t('practice.aiUnavailableRetry') : response?.data?.message || t('practice.aiError'));
    } finally {
      try { await refreshRevisionState(q.id); } catch { /* Refresh on the next state request. */ }
      setAiBusy(false);
    }
  };

  const handleAdoptRevision = async (usageLogId: number) => {
    if (!session?.id || !q?.id || aiRequestInFlight.current) return;
    aiRequestInFlight.current = true;
    setAiBusy(true);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    try {
      await examsApi.submitAnswer(session.id, q.id, userAnswer, { wordCount: countEnglishWords(userAnswer) });
      await writingApi.adoptSuggestion(session.id, usageLogId);
      await refreshRevisionState(q.id);
      setSaveStatus(t('practice.adoptionSaved'));
    } catch {
      setSaveStatus(t('practice.adoptionFailed'));
    } finally {
      aiRequestInFlight.current = false;
      setAiBusy(false);
    }
  };

  const goToQuestion = async (nextIdx: number, reason: 'next_question' | 'prev_question') => {
    if (!q?.id) return;
    await persistAnswer(q.id, userAnswer, q.type);
    if (isWritingQuestionType(q.type)) {
      await telemetry.endTask(reason);
    }
    setCurrentIdx(nextIdx);
  };

  const handleSaveAndExit = async () => {
    if (q?.id) {
      await persistAnswer(q.id, userAnswer, q.type);
    }
    navigate('/student/exams');
  };

  const handleFinishPractice = async () => {
    if (!session?.id || submitting) return;
    const ok = await confirm({
      title: t('practice.confirmFinishTitle'),
      message: t('practice.confirmFinishMessage'),
      confirmLabel: t('practice.confirmFinishAction'),
      cancelLabel: t('practice.confirmFinishCancel'),
    });
    if (!ok) return;

    setSubmitting(true);
    setSaveStatus(t('practice.submitting'));
    try {
      if (q?.id) {
        await persistAnswer(q.id, userAnswer, q.type);
      }
      if (isWritingQuestionType(q?.type)) {
        await telemetry.endTask('next_question');
      }
      const answers = questions.map((item) => ({
        questionId: item.id,
        content: answersByQuestionId[item.id] ?? (item.id === q?.id ? userAnswer : ''),
        wordCount: countEnglishWords(answersByQuestionId[item.id] ?? (item.id === q?.id ? userAnswer : '')),
      }));
      await examsApi.submit(session.id, answers);
      if (student?.id && examId) {
        localStorage.removeItem(practiceLastQuestionStorageKey(student.id, Number(examId)));
      }
      navigate(`/student/result/${examId}`);
    } catch {
      setSaveStatus(t('practice.submitFail'));
      setSubmitting(false);
    }
  };

  const answeredCount = countAnsweredQuestions(
    questions.map((item) => item.id),
    answersByQuestionId,
  );
  const progressLabel = t('practice.progressLabel', {
    answered: String(answeredCount),
    total: String(questions.length),
  });

  if (loading) {
    return (
      <div className="flex justify-center items-center" style={{ minHeight: '50vh' }}>
        <div className="spinner" />
      </div>
    );
  }

  if (error || !q) {
    return (
      <div className="container content py-xl">
        <div className="alert alert-danger">{error || t('practice.loadError')}</div>
        <button type="button" className="btn btn-secondary mt-md" onClick={() => navigate('/student/exams')}>
          {t('practice.backList')}
        </button>
      </div>
    );
  }

  return (
    <div className="exam-page practice-room">
      <div className="header" style={{ position: 'relative' }}>
        <div className="container header-inner exam-room-bar">
          <div className="flex items-center gap-lg min-w-0">
            <span className="badge badge-primary">{t('practice.modeLabel')}</span>
            <span className="min-w-0" style={{ fontWeight: 600 }}>
              {session?.exam?.title || t('exam.loading')}
            </span>
          </div>
          <div className="flex flex-col gap-sm min-w-0" style={{ flex: 1, maxWidth: 420 }}>
            <ExamProgressBar answeredCount={answeredCount} totalCount={questions.length} label={progressLabel} />
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm shrink-0"
            onClick={() => void handleSaveAndExit()}
            disabled={submitting || aiBusy}
          >
            {t('practice.saveAndExit')}
          </button>
        </div>
      </div>

      <div
        className="container content py-xl exam-room-content"
        style={{
          paddingBottom: 'max(var(--space-xl), env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className={`mx-auto w-full exam-panel${isWriting ? ' exam-panel--writing' : ' card'}`}>
          {isWriting ? (
            <WritingExamWorkspace
              question={q}
              questionIndex={currentIdx}
              totalQuestions={questions.length}
              userAnswer={userAnswer}
              wordCount={countEnglishWords(userAnswer)}
              imageSrc={getQuestionImageSrc(q.imageUrl)}
              locale={locale}
              submitting={submitting}
              mode="practice"
              promptZoneRef={promptZoneRef}
              aiBusy={aiBusy}
              placeholder={t(
                isWritingQuestionType(q.type) ? writingPlaceholderI18nKey(q.type) : 'exam.writingPlaceholder',
              )}
              revisionLimit={revisionState?.limit ?? session?.aiSettingsSnapshot?.revisionLimit ?? 1}
              revisionUsed={revisionState?.used ?? 0}
              scoreLimit={revisionState?.scoreLimit ?? session?.aiSettingsSnapshot?.scoreLimit ?? 1}
              scoreUsed={revisionState?.scoreUsed ?? 0}
              scoreUnavailable={!revisionState || revisionState.scorePending}
              revisionUnavailable={!revisionState || revisionState.pending}
              revisionHistory={revisionState?.history ?? []}
              revisionFeedback={revisionFeedback}
              scoreFeedback={scoreFeedback}
              revisionFeedbackOutdated={revisionFeedbackOutdated}
              scoreFeedbackOutdated={scoreFeedbackOutdated}
              revisionAiUsageLogId={revisionAiUsageLogId}
              scoreAiUsageLogId={scoreAiUsageLogId}
              onChange={handleWritingChange}
              onFocus={() => undefined}
              onBlur={() => undefined}
              onCompositionStart={() => undefined}
              onCompositionEnd={() => undefined}
              onHintOpen={telemetry.openHint}
              onHintClose={telemetry.closeHint}
              onAiRevision={() => void handleAiRevision()}
              onAiScore={() => void handleAiScore()}
              onAdoptRevision={usageLogId => void handleAdoptRevision(usageLogId)}
              onFeedbackPanelOpen={(kind, aiUsageLogId) => {
                if (kind === 'revision') telemetry.openRevisionFeedback(aiUsageLogId);
                else telemetry.openFinalFeedback(aiUsageLogId);
              }}
              onFeedbackPanelClose={(kind) => {
                if (kind === 'revision') telemetry.closeRevisionFeedback();
                else telemetry.closeFinalFeedback();
              }}
            />
          ) : (
            <>
              <div className="mb-2xl">
                <h3 className="mb-lg">{t('exam.question', { n: currentIdx + 1 })}</h3>
                <QuestionRichContent
                  content={q.content}
                  contentHtml={q.contentHtml}
                  className="mb-xl text-lg font-medium question-rich-content question-rich-content--exam"
                />
                {q.imageUrl ? (
                  <figure className="exam-question-image">
                    <img
                      src={getQuestionImageSrc(q.imageUrl)}
                      alt={q.imageAlt || 'Question image'}
                      loading="eager"
                      decoding="async"
                    />
                    {q.imageAlt ? <figcaption>{q.imageAlt}</figcaption> : null}
                  </figure>
                ) : null}
              </div>

              <div className="form-group mb-2xl">
                {isChoiceQuestion(q.type) ? (
                  <div
                    className="flex flex-col gap-md"
                    role={q.type === 'multiple_selection' ? 'group' : 'radiogroup'}
                    aria-label={t('exam.question', { n: currentIdx + 1 })}
                  >
                    {(q.options ?? []).map((opt, i) => {
                      const label = String.fromCharCode(65 + i);
                      const isMulti = q.type === 'multiple_selection';
                      const isSelected = isMulti ? userAnswer.split(',').includes(label) : userAnswer === label;

                      return (
                        <label
                          key={i}
                          className="p-md choice-option flex items-center gap-md"
                          style={{
                            border: isSelected ? '2px solid var(--color-primary)' : '2px solid transparent',
                            background: isSelected ? 'var(--color-primary-light)' : 'white',
                          }}
                        >
                          <input
                            type={isMulti ? 'checkbox' : 'radio'}
                            className="choice-option__input"
                            name={`question-${q.id}`}
                            value={label}
                            checked={isSelected}
                            disabled={aiBusy || submitting}
                            onChange={() => handleSelectionChange(label, isMulti)}
                          />
                          <span
                            aria-hidden="true"
                            className="option-marker flex items-center justify-center rounded-full font-bold"
                            style={{
                              background: isSelected ? 'var(--color-primary)' : 'var(--palette-f0f4f8)',
                              color: isSelected ? 'white' : 'var(--palette-64748b)',
                            }}
                          >
                            {label}
                          </span>
                          <span className="text-md min-w-0">{formatOptionText(opt, label)}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </>
          )}

          <div className="exam-actions-bar flex flex-col-reverse gap-md sm:flex-row sm:flex-wrap justify-between items-stretch sm:items-center">
            <div className="text-xs text-secondary self-center sm:self-auto">{saveStatus || null}</div>
            <ExamQuestionNavButtons
              previousLabel={t('exam.previous')}
              nextLabel={currentIdx >= questions.length - 1 ? t('practice.finish') : t('exam.next')}
              onPrevious={() => void goToQuestion(currentIdx - 1, 'prev_question')}
              onNext={() => {
                if (currentIdx >= questions.length - 1) {
                  void handleFinishPractice();
                  return;
                }
                void goToQuestion(currentIdx + 1, 'next_question');
              }}
              previousDisabled={currentIdx === 0 || aiBusy || submitting}
              nextDisabled={aiBusy || submitting}
              showNextArrow={currentIdx < questions.length - 1}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default WritingPracticeRoom;
