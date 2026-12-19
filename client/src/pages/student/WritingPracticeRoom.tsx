import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { corpusApi, examsApi, getServerOrigin, writingApi } from '../../api';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';
import { useConfirm } from '../../components/ConfirmProvider';
import ChoiceQuestionOptions from '../../components/ChoiceQuestionOptions';
import ExamQuestionNavButtons from '../../components/ExamQuestionNavButtons';
import ExamProgressBar from '../../components/ExamProgressBar';
import QuestionRichContent from '../../components/QuestionRichContent';
import WritingExamWorkspace from '../../components/WritingExamWorkspace';
import PracticeScaffoldPanel, { type ActivityState } from '../../components/PracticeScaffoldPanel';
import { EflPracticePanel } from '../../components/EflPracticePanel';
import { useWritingTaskTelemetry } from '../../hooks/useWritingTaskTelemetry';
import { isWritingQuestionType, writingPlaceholderI18nKey } from '../../utils/writingQuestionMeta';
import { emailAnswerBody } from '../../utils/emailAnswerFormat';
import { isAiFeedbackOutdated } from '../../utils/aiFeedbackStaleness';
import { countAnsweredQuestions, practiceLastQuestionStorageKey } from '../../utils/examTypeInstructions';
import {
  clearSyncedPracticeDraft, createPracticeDraft, practiceDraftScope, readPracticeDrafts,
  writePracticeDraft, type PracticeDraft,
} from '../../utils/practiceDrafts';
import './WritingRoom.css';

type RevisionState = {
  limit: number;
  used: number;
  pending: boolean;
  scoreLimit: number;
  scoreUsed: number;
  scorePending: boolean;
  latestScore?: { aiUsageLogId: number; inputContent: string | null; aiFeedback: string; aiScore: number | null; writingScore: number | null } | null;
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

// Only navigate with a complete, ordered activity state for this session.
function checkedActivities(state: ActivityState, questions: Question[]): ActivityState {
  if (!Array.isArray(state?.items) || state.items.length !== questions.length ||
      !Number.isInteger(state.current) || state.current < 0 || state.current > questions.length ||
      state.items.some((item, i) => item.questionId !== questions[i].id || Boolean(item.grade) !== (i < state.current))) {
    throw new Error('Invalid practice progress');
  }
  return state;
}

function lockedAt(state: ActivityState, index: number) {
  const entry = state.items[index];
  return state.policy === 'efl-v2' && Boolean(entry?.grade || entry?.status === 'review');
}

async function loadActivities(sessionId: number, questions: Question[]) {
  return checkedActivities((await writingApi.activities(sessionId)).data, questions);
}

/** Practice sets replace numbered hints with criterion scaffolds sent by the activity state. */
function withoutHints(contentJson: unknown): unknown {
  if (!contentJson || typeof contentJson !== 'object' || Array.isArray(contentJson) || !('hints' in contentJson)) return contentJson;
  const { hints: _hints, ...rest } = contentJson as Record<string, unknown>;
  return rest;
}

function isChoiceQuestion(type: string | undefined): boolean {
  return type === 'multiple_choice' || type === 'multiple_selection';
}

function countEnglishWords(input: string): number {
  const text = emailAnswerBody(String(input || ''));
  const matches = text.trim().match(/\p{Script=Han}|[A-Za-z]+(?:[-'][A-Za-z]+)*/gu);
  return matches ? matches.length : 0;
}

function getQuestionImageSrc(url?: string): string {
  if (!url) return '';
  return /^https?:\/\//i.test(url) ? url : `${getServerOrigin()}${url}`;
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
  const [draftNotice, setDraftNotice] = useState<'' | 'practice.saveFailedRetry' | 'practice.draftRestored' | 'practice.draftNotPersistent'>('');
  const writeQueue = useRef<Promise<boolean>>(Promise.resolve(true));
  const pendingDrafts = useRef(new Map<number, PracticeDraft>());
  const actionInFlight = useRef(false);
  const [aiBusy, setAiBusy] = useState(false);
  const aiRequestInFlight = useRef(false);
  const [revisionStates, setRevisionStates] = useState<Record<number, RevisionState>>({});
  const [submitting, setSubmitting] = useState(false);
  const [revisionFeedback, setRevisionFeedback] = useState<string | null>(null);
  const [revisionFeedbackAnswer, setRevisionFeedbackAnswer] = useState<string | null>(null);
  const [revisionAiUsageLogId, setRevisionAiUsageLogId] = useState<number | undefined>();
  const [activities, setActivities] = useState<ActivityState | null>(null);
  const [activityError, setActivityError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);

  const promptZoneRef = useRef<HTMLElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const questionEnteredAtRef = useRef(Date.now());
  const draftBeforeAiRef = useRef<string>('');
  const activeQuestionIdRef = useRef<number | null>(null);

  const q = questions[currentIdx];
  const item = activities?.items[currentIdx];
  const toolkit = activities?.policy === 'efl-v2';
  const efl = toolkit && item?.efl;
  const locked = activities ? lockedAt(activities, currentIdx) : false;
  const waiting = efl && item?.status === 'review';
  const needsDraft = efl && !item?.grade && !waiting;
  const blank = !(q?.type === 'email_writing' ? emailAnswerBody(userAnswer) : userAnswer).trim();
  const supportRef = useRef<HTMLDivElement>(null);
  const en = locale === 'en';
  const isWriting = isWritingQuestionType(q?.type);
  const revisionState = q ? revisionStates[q.id] : undefined;
  const revisionFeedbackOutdated = isAiFeedbackOutdated(revisionFeedback, revisionFeedbackAnswer, userAnswer);
  const score = revisionState?.latestScore;
  const scoreFeedback = score && [
    score.aiScore != null && `${t('result.scoreLabel')}：${score.aiScore} / 100`,
    score.writingScore != null && `${t('result.toeflScore')}：${score.writingScore} / 5`,
    score.aiFeedback,
  ].filter(Boolean).join('\n\n');
  const scoreFeedbackOutdated = isAiFeedbackOutdated(score?.aiFeedback, score?.inputContent, userAnswer);
  const telemetry = useWritingTaskTelemetry({
    sessionId: session?.id,
    questionId: isWriting ? q?.id : undefined,
    questionType: isWriting ? q?.type : undefined,
    orderNum: isWriting ? q?.orderNum : undefined,
    promptZoneRef,
  });

  const draftKey = practiceDraftScope(student?.id, session?.id);

  const cancelScheduledSave = useCallback(() => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
  }, []);
  useEffect(() => cancelScheduledSave, [cancelScheduledSave]);

  const persistAnswer = useCallback(
    (questionId: number, content: string, questionType?: string) => {
      if (!session?.id) return Promise.resolve(false);
      const submittedDraft = pendingDrafts.current.get(questionId);
      const save = async () => {
        const segmentSeconds = Math.max(0, Math.round((Date.now() - questionEnteredAtRef.current) / 1000));
        setSaveStatus(t('exam.saving'));
        try {
          await examsApi.submitAnswer(session.id, questionId, content, {
            wordCount: countEnglishWords(content),
            writingDurationSeconds: isWritingQuestionType(questionType) ? segmentSeconds : undefined,
            timeSpentSeconds: segmentSeconds > 0 ? segmentSeconds : undefined,
          });
          questionEnteredAtRef.current = Date.now();
          if (submittedDraft?.content === content) clearSyncedPracticeDraft(draftKey, submittedDraft);
          if (pendingDrafts.current.get(questionId) === submittedDraft && (!submittedDraft || submittedDraft.content === content)) {
            pendingDrafts.current.delete(questionId);
            setDraftNotice('');
            setSaveStatus(t('exam.saved'));
          }
          return true;
        } catch {
          setSaveStatus(t('exam.unsaved'));
          setDraftNotice(previous => previous === 'practice.draftNotPersistent' ? previous : 'practice.saveFailedRetry');
          return false;
        }
      };
      // A delayed auto-save must finish before a newer edit or explicit exit is saved.
      writeQueue.current = writeQueue.current.then(save);
      return writeQueue.current;
    },
    [draftKey, session?.id, t],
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

    let cancelled = false;
    const boot = async () => {
      setLoading(true);
      setError('');
      setActivityError('');
      try {
        const res = await examsApi.startPractice(Number(examId));
        if (cancelled) return;
        const loadedQuestions: Question[] = res.data.questions ?? [];
        const progress = await loadActivities(res.data.session.id, loadedQuestions);
        if (cancelled) return;
        setActivities(progress);
        setSession(res.data.session);
        setQuestions(loadedQuestions);
        const initial: Record<number, string> = {};
        for (const answer of res.data.session?.answers ?? []) {
          if (answer.questionId) {
            initial[answer.questionId] = String(answer.content ?? '');
          }
        }
        const restoredKey = practiceDraftScope(student.id, res.data.session.id);
        const drafts = readPracticeDrafts(restoredKey, loadedQuestions.map(item => item.id));
        let newest: PracticeDraft | undefined;
        for (const [id, draft] of drafts) {
          if (draft.content === (initial[id] ?? '') || lockedAt(progress, loadedQuestions.findIndex(entry => entry.id === id))) {
            clearSyncedPracticeDraft(restoredKey, draft);
            drafts.delete(id);
          } else {
            initial[id] = draft.content;
            if (!newest || draft.updatedAt > newest.updatedAt) newest = draft;
          }
        }
        pendingDrafts.current = drafts;
        setDraftNotice(newest ? 'practice.draftRestored' : '');
        setAnswersByQuestionId(initial);
        const storageKey = practiceLastQuestionStorageKey(student.id, Number(examId));
        const savedIdx = newest ? loadedQuestions.findIndex(item => item.id === newest.questionId) : Number(localStorage.getItem(storageKey) ?? NaN);
        const lastOpen = Math.max(0, Math.min(progress.current, loadedQuestions.length - 1));
        setCurrentIdx(Number.isInteger(savedIdx) && savedIdx >= 0 ? Math.min(savedIdx, lastOpen) : lastOpen);
      } catch (err: unknown) {
        if (cancelled) return;
        const ax = err as { response?: { data?: { message?: unknown } } };
        const message = ax.response?.data?.message;
        const text = typeof message === 'string' ? message : '';
        if (text.includes('已送出') || text.includes('成績')) {
          navigate(`/student/result/${examId}`, { replace: true });
          return;
        }
        setError('practice.loadError');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void boot();
    return () => { cancelled = true; };
  }, [examId, navigate, student?.id, loadAttempt]);

  useEffect(() => {
    if (loading || !student?.id || !examId || questions.length === 0) return;
    localStorage.setItem(practiceLastQuestionStorageKey(student.id, Number(examId)), String(currentIdx));
  }, [currentIdx, examId, loading, questions.length, student?.id]);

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
      setRevisionFeedbackAnswer(null);
      setRevisionAiUsageLogId(undefined);
      draftBeforeAiRef.current = '';
      questionEnteredAtRef.current = Date.now();
      setSaveStatus('');
      setDraftNotice(pendingDrafts.current.has(questionId) ? 'practice.draftRestored' : '');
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
    if (!session?.id || !q?.id || !isWriting || efl || locked) return;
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
  }, [session?.id, q?.id, isWriting, efl, locked, refreshRevisionState]);

  const scheduleSave = useCallback(
    (questionId: number, content: string, type: string) => {
      cancelScheduledSave();
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void persistAnswer(questionId, content, type);
      }, 700);
    },
    [cancelScheduledSave, persistAnswer],
  );

  const updateAnswer = (next: string) => {
    if (!q?.id || actionInFlight.current || locked) return;
    setUserAnswer(next);
    const draft = createPracticeDraft(q.id, next);
    pendingDrafts.current.set(q.id, draft);
    if (!writePracticeDraft(draftKey, draft)) setDraftNotice('practice.draftNotPersistent');
    setSaveStatus(t('exam.unsaved'));
    setAnswersByQuestionId((prev) => ({ ...prev, [q.id]: next }));
    scheduleSave(q.id, next, q.type);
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

  const handleAdoptRevision = async (usageLogId: number) => {
    if (!session?.id || !q?.id || aiRequestInFlight.current) return;
    aiRequestInFlight.current = true;
    setAiBusy(true);
    cancelScheduledSave();
    try {
      if (!await persistAnswer(q.id, userAnswer, q.type)) return;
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

  const afterSaving = async (action?: () => void | Promise<void>) => {
    if (!q || actionInFlight.current || aiBusy) return;
    actionInFlight.current = true;
    setSubmitting(true);
    cancelScheduledSave();
    try {
      if (locked || await persistAnswer(q.id, userAnswer, q.type)) await action?.();
    } finally {
      actionInFlight.current = false;
      setSubmitting(false);
    }
  };

  const gradeActivity = async (preview = false) => {
    const item = activities?.items[currentIdx];
    if (!session?.id || !activities || !item || item.questionId !== q.id) return false;
    setActivityError('');
    if (item.grade) return true;
    if (activities.current !== currentIdx) {
      setCurrentIdx(activities.current);
      return false;
    }
    setSaveStatus(preview ? (en ? 'Preparing your hint…' : '正在準備提示…') : (en ? 'Assessing your response…' : '正在評估作答…'));
    try {
      const res = preview
        ? await writingApi.previewActivity(session.id, item.questionId)
        : await writingApi.completeActivity(session.id, item.questionId, userAnswer);
      const progress = checkedActivities(res.data, questions);
      if (!efl && progress.current <= currentIdx) throw new Error('Missing grade');
      setActivities(progress);
      return progress.current > currentIdx;
    } catch (error: unknown) {
      const response = (error as { response?: { status?: number; data?: { message?: string } } }).response;
      // A lost response or duplicate request may follow a successful, one-time grade.
      if (!response || response.status === 409 || (response.status ?? 0) >= 500) {
        const progress = await loadActivities(session.id, questions).catch(() => null);
        if (progress) {
          setActivities(progress);
          if (progress.current > currentIdx) return true;
          const updated = progress.items[currentIdx];
          if (efl && (item.status !== updated?.status || item.round !== updated?.round)) return false;
          if (progress.current < currentIdx) setCurrentIdx(progress.current);
        }
      }
      setActivityError(response?.status === 503 || !response
        ? (locale === 'en' ? 'Scoring is unavailable right now. Try again.' : 'AI 評分暫時無法完成，請再按一次。')
        : response.data?.message || (locale === 'en' ? 'Scoring failed.' : '評分失敗。'));
      return false;
    } finally {
      setSaveStatus('');
      if (efl) requestAnimationFrame(() => supportRef.current?.focus());
    }
  };

  const checkReview = async () => {
    setActivityError('');
    try {
      const progress = await loadActivities(session.id, questions);
      setActivities(progress);
      if (progress.items[currentIdx]?.status === 'review') {
        setSaveStatus(en ? 'Your teacher has not reviewed this yet.' : '老師尚未完成複核。');
      } else {
        setSaveStatus('');
      }
    } catch {
      setActivityError(en ? 'Could not check review status. Please retry.' : '無法查詢複核進度，請稍後重試。');
    }
  };

  const goToQuestion = (nextIdx: number, reason: 'next_question' | 'prev_question') =>
    afterSaving(async () => {
      if (reason === 'next_question' && !await gradeActivity()) return;
      setActivityError('');
      if (isWritingQuestionType(q.type)) await telemetry.endTask(reason);
      setCurrentIdx(nextIdx);
      window.scrollTo(0, 0);
    });

  const handleFinishPractice = async () => {
    if (!session?.id || actionInFlight.current || currentIdx !== questions.length - 1) return;
    const ok = await confirm({
      title: t('practice.confirmFinishTitle'),
      message: t('practice.confirmFinishMessage'),
      confirmLabel: t('practice.confirmFinishAction'),
      cancelLabel: t('practice.confirmFinishCancel'),
    });
    if (!ok) return;
    await afterSaving(async () => {
      if (!await gradeActivity()) return;
      setSaveStatus(t('practice.submitting'));
      try {
        if (isWritingQuestionType(q.type)) await telemetry.endTask('next_question');
        const answers = questions.map((item) => ({
          questionId: item.id,
          content: answersByQuestionId[item.id] ?? '',
          wordCount: countEnglishWords(answersByQuestionId[item.id] ?? ''),
        }));
        await examsApi.submit(session.id, answers);
        for (const draft of pendingDrafts.current.values()) clearSyncedPracticeDraft(draftKey, draft);
        pendingDrafts.current.clear();
        if (student?.id && examId) {
          localStorage.removeItem(practiceLastQuestionStorageKey(student.id, Number(examId)));
        }
        navigate(`/student/result/${examId}`);
      } catch {
        setSaveStatus(t('practice.submitFail'));
      }
    });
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
      <main className="flex justify-center items-center" style={{ minHeight: '50vh' }}>
        <h1>{t('practice.modeLabel')}</h1><div className="spinner" />
      </main>
    );
  }

  if (error || !q) {
    return (
      <main className="container content py-xl">
        <h1>{t('practice.modeLabel')}</h1><div role="alert" className="alert alert-danger">{t(error || 'practice.loadError')}</div>
        <button type="button" className="btn btn-secondary mt-md" onClick={() => setLoadAttempt(value => value + 1)}>
          {locale === 'en' ? 'Retry' : '重新載入'}
        </button>
        <button type="button" className="btn btn-primary mt-md" onClick={() => navigate('/student/exams')}>
          {t('practice.backList')}
        </button>
      </main>
    );
  }

  const support = isWriting && efl && item ? (
    <div tabIndex={-1} ref={supportRef}>
      <EflPracticePanel
        item={item}
        en={en}
        blank={blank}
        busy={submitting || aiBusy}
        canPlan={Boolean(activities?.baseline)}
        preview={() => void afterSaving(async () => { await gradeActivity(true); })}
        refresh={() => void afterSaving(checkReview)}
      />
    </div>
  ) : null;
  const footerNotice = locked ? support : null;

  return (
    <div className="exam-page practice-room writing-room">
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
            onClick={() => void afterSaving(() => { navigate('/student/exams'); })}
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
          {draftNotice && <div className={`alert ${draftNotice === 'practice.draftRestored' ? 'alert-info' : 'alert-danger'} flex flex-wrap items-center gap-md mb-md`}>
            <span role={draftNotice === 'practice.draftRestored' ? 'status' : 'alert'}>{t(draftNotice)}</span>
            <button type="button" className="btn btn-secondary" disabled={submitting || aiBusy}
              onClick={() => void afterSaving()}>{t('practice.retrySave')}</button>
          </div>}
          {activityError ? <p role="alert" className="practice-scaffolds__error">{activityError}</p> : null}
          {isWriting ? (
            <WritingExamWorkspace
              key={q.id}
              readOnly={locked}
              practiceSupport={locked ? null : support}
              question={{ ...q, contentJson: withoutHints(q.contentJson) }}
              scaffoldPanel={!toolkit && q.type !== 'chinese_writing' && item ? (
                <PracticeScaffoldPanel item={item} previous={activities?.items[currentIdx - 1]} threshold={activities?.threshold ?? 4} en={en} />
              ) : null}
              onAiScore={!toolkit && item && !locked ? () => void afterSaving(async () => { await gradeActivity(); }) : undefined}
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
              revisionLimit={locked || efl || item?.preTest ? 0 : revisionState?.limit ?? session?.aiSettingsSnapshot?.revisionLimit ?? 1}
              revisionUsed={revisionState?.used ?? 0}
              scoreLimit={!toolkit && item ? 1 : revisionState?.scoreLimit ?? session?.aiSettingsSnapshot?.scoreLimit ?? 1}
              scoreUsed={!toolkit && item ? (item.grade ? 1 : 0) : revisionState?.scoreUsed ?? 0}
              scoreUnavailable={!toolkit && item ? !item.grade && activities?.current !== currentIdx : !revisionState || revisionState.scorePending}
              revisionUnavailable={!revisionState || revisionState.pending}
              revisionHistory={revisionState?.history ?? []}
              revisionFeedback={revisionFeedback}
              scoreFeedback={scoreFeedback}
              revisionFeedbackOutdated={revisionFeedbackOutdated}
              scoreFeedbackOutdated={scoreFeedbackOutdated}
              revisionAiUsageLogId={revisionAiUsageLogId}
              scoreAiUsageLogId={score?.aiUsageLogId}
              onChange={handleWritingChange}
              onFocus={() => undefined}
              onBlur={() => undefined}
              onCompositionStart={() => undefined}
              onCompositionEnd={() => undefined}
              onHintOpen={telemetry.openHint}
              onHintClose={telemetry.closeHint}
              corpusSearch={session?.aiSettingsSnapshot?.corpusAvailable && !locked && !toolkit && !item?.preTest && q.type !== 'chinese_writing'
                ? (text: string) => corpusApi.search(session.id, q.id, text).then((r) => r.data)
                : undefined}
              onCorpusOpen={telemetry.openCorpus}
              onCorpusClose={telemetry.closeCorpus}
              onAiRevision={() => void handleAiRevision()}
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
                  <ChoiceQuestionOptions
                    options={q.options ?? []}
                    multiple={q.type === 'multiple_selection'}
                    label={t('exam.question', { n: currentIdx + 1 })}
                    selection={userAnswer}
                    disabled={aiBusy || submitting || locked}
                    onSelect={letter => handleSelectionChange(letter, q.type === 'multiple_selection')}
                  />
                ) : null}
              </div>
            </>
          )}

          <div className={footerNotice
            ? 'exam-actions-bar practice-actions-with-notice'
            : 'exam-actions-bar flex flex-col-reverse gap-md sm:flex-row sm:flex-wrap justify-between items-stretch sm:items-center'}>
            <div className="self-center sm:self-auto">
              {footerNotice}
              <div role="status" className="text-sm text-secondary">{saveStatus || null}</div>
            </div>
            <ExamQuestionNavButtons
              previousLabel={t('exam.previous')}
              nextLabel={waiting ? (en ? 'Awaiting review' : '等待老師複核') : needsDraft
                ? (item?.preTest ? (en ? 'Submit pre-test' : '送出前測')
                  : (item?.round ?? 0) > 0 ? (en ? 'Submit revision' : '送出修改稿') : (en ? 'Submit draft' : '送出第一稿'))
                : currentIdx >= questions.length - 1 ? t('practice.finish') : t('exam.next')}
              onPrevious={() => void goToQuestion(currentIdx - 1, 'prev_question')}
              onNext={() => {
                if (needsDraft) {
                  void afterSaving(async () => { await gradeActivity(); });
                  return;
                }
                if (currentIdx >= questions.length - 1) {
                  void handleFinishPractice();
                  return;
                }
                void goToQuestion(currentIdx + 1, 'next_question');
              }}
              previousDisabled={currentIdx === 0 || aiBusy || submitting}
              nextDisabled={aiBusy || submitting || waiting || (blank && (needsDraft || (!toolkit && isWriting)))}
              showNextArrow={!waiting && !needsDraft && currentIdx < questions.length - 1}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default WritingPracticeRoom;
