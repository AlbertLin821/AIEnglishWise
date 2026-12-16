import { ExamAdvice } from '../../components/ExamAdvice';
import { selectedChoiceText } from '../../utils/choiceQuestion';
import ChoiceQuestionOptions from '../../components/ChoiceQuestionOptions';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useParams, useNavigate } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import { cheatApi, examsApi, getServerOrigin } from '../../api';
import { useCheatSocketStatus } from '../../hooks/useCheatSocketStatus';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';
import { getStudentExamSocketLine, getStudentString, type StudentLocale } from '../../i18n/studentMessages';
import { isWritingQuestionType, writingPlaceholderI18nKey } from '../../utils/writingQuestionMeta';
import { emailAnswerBody, parseEmailAnswer } from '../../utils/emailAnswerFormat';
import { hasAnswerContent } from '../../utils/examTypeInstructions';
import ExamQuestionNavButtons from '../../components/ExamQuestionNavButtons';
import QuestionRichContent from '../../components/QuestionRichContent';
import WritingExamWorkspace from '../../components/WritingExamWorkspace';
import './WritingRoom.css';

interface Question {
  id: number;
  type: string;
  content?: string;
  contentHtml?: string;
  contentJson?: unknown;
  imageUrl?: string;
  imageAlt?: string;
  options?: any;
  orderNum: number;
  timeLimit?: number | null;
  word1?: string;
  word2?: string;
}

function isWritingQuestion(type: string | undefined): boolean {
  return (
    type === 'essay' ||
    type === 'general_paragraph_writing' ||
    type === 'essay_writing' ||
    type === 'paragraph_writing' ||
    type === 'email_writing' ||
    type === 'academic_discussion' || type === 'chinese_writing'
  );
}

function countEnglishWords(input: string): number {
  // Email answers store To/Subject headers; count the body only.
  const text = emailAnswerBody(String(input || ''));
  const matches = text.trim().match(/\p{Script=Han}|[A-Za-z]+(?:[-'][A-Za-z]+)*/gu);
  return matches ? matches.length : 0;
}

function isMobileOrTabletBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const touchPoints = navigator.maxTouchPoints || 0;
  const coarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (platform === 'MacIntel' && touchPoints > 1) || coarsePointer;
}

function isAppleMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const touchPoints = navigator.maxTouchPoints || 0;
  return /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
}

function isEditableElement(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName.toLowerCase();
  return tag === 'textarea' || tag === 'input' || element.getAttribute('contenteditable') === 'true';
}

function canUseExamFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.documentElement.requestFullscreen) && !isAppleMobileBrowser();
}

function getHiddenCheatDelayMs(): number {
  return isMobileOrTabletBrowser() ? 10_000 : 12_000;
}

function getQuestionImageSrc(url?: string): string {
  if (!url) return '';
  return /^https?:\/\//i.test(url) ? url : `${getServerOrigin()}${url}`;
}

function getProhibitedExtensionArtifact(): string | null {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  if (
    root.hasAttribute('data-new-gr-c-s-check-loaded') ||
    root.hasAttribute('data-gr-ext-installed')
  ) {
    return 'grammarly';
  }
  if (root.classList.contains('translated-ltr') || root.classList.contains('translated-rtl')) {
    return 'browser_translate';
  }
  const found = document.querySelector(
    [
      'grammarly-extension',
      'grammarly-popups',
      '[data-grammarly-shadow-root]',
      '[data-grammarly-part]',
      '[id^="grammarly"]',
      '[class*="grammarly"]',
      '[id*="highlight-translator" i]',
      '[class*="highlight-translator" i]',
      '[id*="highlight_translator" i]',
      '[class*="highlight_translator" i]',
      '[id*="translator" i]',
      '[class*="translator" i]',
      '[id*="translate" i]',
      'iframe[src*="translate" i]',
      '.skiptranslate',
      '#goog-gt-tt',
      '.goog-te-banner-frame',
      '.goog-tooltip',
    ].join(', '),
  );
  if (!found) return null;
  const marker = `${found.id || ''} ${typeof found.className === 'string' ? found.className : ''}`;
  if (/grammarly/i.test(marker) || found.tagName.toLowerCase().includes('grammarly')) return 'grammarly';
  if (/highlight[-_]?translator/i.test(marker)) return 'highlight_translator';
  if (/goog|translate|translator/i.test(marker)) return 'translation_tool';
  return 'prohibited_extension';
}

function hasChineseCharacters(input: string): boolean {
  return /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(input);
}

function removeChineseCharacters(input: string): string {
  return String(input || '').replace(/[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/g, '');
}

const CHEAT_GUARD_GRACE_MS = 5_000;
type ConnectionState = 'online' | 'syncing' | 'offline';

type ExamRoomMessage = {
  title: string;
  message: string;
  redirectTo?: string;
};

type WritingTelemetryEvent = {
  questionId?: number;
  eventType: string;
  payload?: unknown;
  createdAt?: string;
};

type WritingTelemetrySnapshot = {
  questionId: number;
  content: string;
  wordCount?: number;
  writingDurationSeconds?: number;
  snapshotType?: string;
  capturedAt?: string;
};

type WritingTelemetryAiUsage = {
  questionId?: number;
  featureType: string;
  inputContent?: string;
  aiResponse?: string;
  adopted?: boolean;
  studentTextBefore?: string;
  studentTextAfter?: string;
  adoptedChanges?: unknown;
  createdAt?: string;
  adoptedAt?: string;
};

type WritingTelemetryBatch = {
  events: WritingTelemetryEvent[];
  snapshots: WritingTelemetrySnapshot[];
  aiUsages: WritingTelemetryAiUsage[];
};

function getDraftStorageKey(sessionId: number | string) {
  return `exam-draft:${sessionId}`;
}

function readLocalDraft(sessionId: number | string): {
  answers?: Record<string, string>;
  pendingQuestionIds?: number[];
} | null {
  try {
    const raw = localStorage.getItem(getDraftStorageKey(sessionId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function formatCheatWarningMessage(locale: StudentLocale, type: string, result?: any): string {
  const eventType = String(result?.eventType || type || '');
  if (eventType === 'chinese_input' && result?.observationOnly) {
    return locale === 'en'
      ? 'Please switch to an English keyboard. This input-method reminder does not lock your exam.'
      : '請切換為英文輸入法再繼續作答。輸入法提醒不會鎖定考試。';
  }
  if (eventType === 'exit_fullscreen' && result?.observationOnly) {
    return locale === 'en' ? 'Leaving fullscreen was recorded. Return to fullscreen to continue your exam.' : '已記錄退出全螢幕。請恢復全螢幕後繼續作答。';
  }
  if (result?.observationOnly) {
    return locale === 'en'
      ? 'The system detected unusual activity and recorded a warning. Repeated abnormal behavior or clear rule violations may lock or terminate your exam.'
      : '系統偵測到異常操作，已記錄為警告；若持續異常或發生明確違規，可能遭封鎖或強制結束考試。';
  }
  const warningNumber = Number(result?.warningNumber);
  const remainingWarnings = Number(result?.remainingWarnings);
  const isChineseInput = eventType === 'chinese_input';

  if (Number.isFinite(warningNumber) && Number.isFinite(remainingWarnings)) {
    const key = isChineseInput
      ? remainingWarnings > 0
        ? 'exam.warningChineseCount'
        : 'exam.warningChineseFinal'
      : remainingWarnings > 0
        ? 'exam.warningCount'
        : 'exam.warningFinal';
    return getStudentString(locale, key, { warningNumber, remainingWarnings });
  }

  const serverMessage = String(result?.message ?? '').trim();
  if (serverMessage) return serverMessage;
  return getStudentString(locale, isChineseInput ? 'exam.warningChineseInput' : 'exam.warningFirst');
}

const ExamRoom: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { locale, t } = useStudentLocale();

  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answersByQuestionId, setAnswersByQuestionId] = useState<Record<number, string>>({});
  const [userAnswer, setUserAnswer] = useState('');
  const [session, setSession] = useState<any>(null);
  const examDeadlineRef = useRef<number | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [clockNow, setClockNow] = useState(Date.now());
  const serverClockOffsetRef = useRef(0);
  const advancingExpiredQuestionRef = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [questionChanging, setQuestionChanging] = useState(false);
  const questionChangingRef = useRef(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [isPaused, setIsPaused] = useState(false);
  const [pauseMessage, setPauseMessage] = useState('');
  const [warningMessage, setWarningMessage] = useState('');
  /**
   * 'entry' = 首次進入考場尚未進入全螢幕；'restore' = 曾進入全螢幕後退出（或老師解除鎖定後）需恢復。
   * 兩者文案不同，避免首次進場就顯示「老師已解除鎖定」造成誤解。
   */
  const [fullscreenPrompt, setFullscreenPrompt] = useState<'entry' | 'restore' | null>(null);
  const warningDialogRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!(warningMessage || fullscreenPrompt) || isPaused) return;
    const previous = document.activeElement as HTMLElement | null;
    warningDialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, [warningMessage, fullscreenPrompt, isPaused]);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const reviewCancelRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!submitConfirmOpen || isPaused) return;
    const previous = document.activeElement;
    reviewCancelRef.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, [submitConfirmOpen, isPaused]);
  const [connectionState, setConnectionState] = useState<ConnectionState>('online');
  const [lastSuccessfulSaveAt, setLastSuccessfulSaveAt] = useState<number | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [systemMessage, setSystemMessage] = useState<ExamRoomMessage | null>(null);

  const systemDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = systemDialog.current;
    if (!systemMessage || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [systemMessage]);

  const socketRef = useRef<Socket | null>(null);
  const [examSocket, setExamSocket] = useState<Socket | null>(null);
  const wsStatus = useCheatSocketStatus(examSocket);
  const hasSubmittedRef = useRef(false);
  const initExamStartedRef = useRef(false);
  /** 進入考場後短暫忽略 visibility/back，避免全螢幕與頁面還原造成誤判 */
  const cheatGuardReadyRef = useRef(false);
  const cheatGuardGraceUntilRef = useRef(0);
  const hiddenCheatTimerRef = useRef<number | null>(null);
  const blurCheatTimerRef = useRef<number | null>(null);
  /** 重新整理／關閉分頁時會觸發 blur，不應記為作弊（否則 reload 後 session 被後端設為 paused） */
  const pageLeaveRef = useRef(false);
  /** 每題最後成功儲存內容，用來避免自動存檔重複寫入 */
  const lastSavedAnswersRef = useRef<Record<number, string>>({});
  const answersByQuestionIdRef = useRef<Record<number, string>>({});
  const pendingQuestionIdsRef = useRef<Set<number>>(new Set());
  const userAnswerRef = useRef(userAnswer);
  const submittingRef = useRef(false);
  const cheatReportInFlightRef = useRef(false);
  const lastCheatReportAtRef = useRef(0);
  const fullscreenActivatedRef = useRef(false);
  const grammarExtensionReportedRef = useRef(false);
  const chineseInputAttemptRef = useRef(0);
  const isComposingRef = useRef(false);
  const questionEnteredAtRef = useRef(Date.now());
  const virtualKeyboardGraceUntilRef = useRef(0);
  const lastEditableFocusAtRef = useRef(0);
  const telemetryQueueRef = useRef<WritingTelemetryBatch>({ events: [], snapshots: [], aiUsages: [] });
  const lastSnapshotContentByQuestionRef = useRef<Record<number, string>>({});
  const lastEditedAtByQuestionRef = useRef<Record<number, number>>({});
  const typingStopTimerRef = useRef<number | null>(null);
  const activeTypingQuestionIdRef = useRef<number | null>(null);
  const sessionTelemetryOpenedRef = useRef<number | null>(null);
  const student = JSON.parse(localStorage.getItem('student') || '{}');

  const persistDraft = useCallback((answers: Record<number, string>, pendingIds = pendingQuestionIdsRef.current) => {
    if (!session?.id) return;
    try {
      localStorage.setItem(
        getDraftStorageKey(session.id),
        JSON.stringify({
          sessionId: session.id,
          examId: Number(examId),
          answers,
          pendingQuestionIds: Array.from(pendingIds),
          updatedAt: Date.now(),
        }),
      );
    } catch {
      /* local storage may be full or blocked; server saves still continue. */
    }
    setPendingSyncCount(pendingIds.size);
  }, [examId, session?.id]);

  // Assessment exams must not persist practice research logs (hints / AI drafts / task timing).
  const enqueueTelemetryEvent = useCallback((_event: WritingTelemetryEvent) => {
    /* no-op in exam mode */
  }, []);

  const enqueueTelemetrySnapshot = useCallback((_snapshot: WritingTelemetrySnapshot) => {
    /* no-op in exam mode */
  }, []);

  const flushTelemetry = useCallback(async (_options?: { keepalive?: boolean }) => {
    telemetryQueueRef.current = { events: [], snapshots: [], aiUsages: [] };
    return true;
  }, []);

  const stopTypingTelemetry = useCallback((questionId: number | null, reason = 'idle') => {
    if (!questionId || activeTypingQuestionIdRef.current !== questionId) return;
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    const content = String(answersByQuestionIdRef.current[questionId] ?? '');
    enqueueTelemetryEvent({
      questionId,
      eventType: 'typing_stopped',
      createdAt: new Date().toISOString(),
      payload: {
        reason,
        wordCount: countEnglishWords(content),
        contentLength: content.length,
      },
    });
    activeTypingQuestionIdRef.current = null;
  }, [enqueueTelemetryEvent]);

  const armCheatGuard = useCallback((ms = CHEAT_GUARD_GRACE_MS) => {
    cheatGuardReadyRef.current = false;
    cheatGuardGraceUntilRef.current = Date.now() + ms;
    window.setTimeout(() => {
      if (Date.now() >= cheatGuardGraceUntilRef.current) {
        cheatGuardReadyRef.current = true;
      }
    }, ms);
  }, []);

  const armVirtualKeyboardGrace = useCallback((ms = 3500) => {
    if (!isMobileOrTabletBrowser()) return;
    virtualKeyboardGraceUntilRef.current = Math.max(virtualKeyboardGraceUntilRef.current, Date.now() + ms);
  }, []);

  const isInVirtualKeyboardGrace = useCallback(() => {
    if (!isMobileOrTabletBrowser()) return false;
    if (Date.now() < virtualKeyboardGraceUntilRef.current) return true;
    if (Date.now() - lastEditableFocusAtRef.current < 8000) return true;
    return isEditableElement(document.activeElement);
  }, []);

  const requestFullscreenSilently = useCallback(() => {
    if (!canUseExamFullscreen()) {
      fullscreenActivatedRef.current = false;
      setFullscreenPrompt(null);
      return;
    }
    const el = document.documentElement;
    if (document.fullscreenElement) {
      fullscreenActivatedRef.current = true;
      setFullscreenPrompt(null);
      return;
    }
    void el.requestFullscreen().then(() => {
      fullscreenActivatedRef.current = true;
      setFullscreenPrompt(null);
    }).catch(() => {
      /* Browsers may require a direct user gesture; keep the exam running. */
      setFullscreenPrompt(fullscreenActivatedRef.current ? 'restore' : 'entry');
    });
  }, []);

  const examRequiresFullscreen = useCallback(() => {
    if (!canUseExamFullscreen()) return false;
    if (!session || loading || isPaused || hasSubmittedRef.current) return false;
    return session.status !== 'submitted' && session.status !== 'graded';
  }, [isPaused, loading, session]);

  const applyExamState = useCallback((payload: any) => {
    if (typeof payload?.serverNow === 'number') {
      serverClockOffsetRef.current = payload.serverNow - Date.now();
      setClockNow(payload.serverNow);
    }
    const nextSession = payload?.session;
    const nextQuestions = payload?.questions;
    if (Array.isArray(nextQuestions) && nextQuestions.length > 0) {
      setQuestions(nextQuestions);
      if (nextSession?.exam?.kind !== 'practice' && nextSession?.startedAt && nextQuestions.every((question: Question) => question.timeLimit)) {
        const elapsedMinutes = Math.max(0, (Date.now() + serverClockOffsetRef.current - new Date(nextSession.startedAt).getTime()) / 60000);
        let cumulative = 0;
        const activeIndex = nextQuestions.findIndex((question: Question) => {
          cumulative += question.timeLimit ?? 0;
          return elapsedMinutes < cumulative;
        });
        setCurrentIdx(activeIndex < 0 ? nextQuestions.length - 1 : activeIndex);
      }
    }
    if (nextSession) {
      setSession(nextSession);
      if (Array.isArray(nextSession.answers)) {
        const nextAnswers: Record<number, string> = {};
        for (const answer of nextSession.answers) {
          const questionId = Number(answer?.questionId);
          if (Number.isFinite(questionId)) {
            nextAnswers[questionId] = String(answer?.content ?? '');
          }
        }
        const draft = readLocalDraft(nextSession.id);
        const draftAnswers = draft?.answers && typeof draft.answers === 'object'
          ? Object.fromEntries(
              Object.entries(draft.answers).map(([key, value]) => [Number(key), String(value ?? '')]),
            )
          : {};
        const mergedAnswers = { ...nextAnswers, ...draftAnswers };
        const pendingIds = new Set(
          (draft?.pendingQuestionIds || []).map((id) => Number(id)).filter((id) => Number.isFinite(id)),
        );
        answersByQuestionIdRef.current = mergedAnswers;
        lastSavedAnswersRef.current = nextAnswers;
        pendingQuestionIdsRef.current = pendingIds;
        setPendingSyncCount(pendingIds.size);
        setAnswersByQuestionId(mergedAnswers);
      }
      if (nextSession.status === 'paused') {
        setIsPaused(true);
        setPauseMessage(getStudentString(locale, 'exam.pauseWaitTeacher'));
      } else {
        setIsPaused(false);
        setPauseMessage('');
      }
    }
    const remaining = typeof payload?.timeRemainingSeconds === 'number'
      ? payload.timeRemainingSeconds : Number(payload?.timeLimit) * 60;
    if (Number.isFinite(remaining)) {
      examDeadlineRef.current = Date.now() + remaining * 1000;
      setTimeLeft(remaining);
    }
  }, [locale]);

  const syncExamState = useCallback(async () => {
    if (!examId || !student.id) return;
    const response = await examsApi.start(Number(examId), student.id);
    applyExamState(response.data);
  }, [applyExamState, examId, student.id]);

  const applyCheatReportResult = useCallback((type: string, result: any) => {
    const status = result?.status || result?.action;
    if (status === 'warning' || status === 'warn') {
      setWarningMessage(formatCheatWarningMessage(locale, type, result));
      return;
    }
    setSession((prev: any) => (prev ? { ...prev, status: 'paused' } : prev));
    setIsPaused(true);
    setPauseMessage(
      type === 'grammar_extension'
        ? getStudentString(locale, 'exam.pauseGrammarExtension')
        : type === 'exit_fullscreen'
          ? getStudentString(locale, 'exam.pauseFullscreenExit')
          : getStudentString(locale, 'exam.pauseForced'),
    );
  }, [locale]);

  // Anti-cheat: tab visibility, browser back, and prohibited writing extensions.
  const reportCheat = useCallback((type: string, details?: any) => {
    if (!session || isPaused || cheatReportInFlightRef.current) return;
    const now = Date.now();
    const bypassGuard = type === 'chinese_input' || details?.bypassGuard === true;
    if (submittingRef.current && !bypassGuard) return;
    const isChineseRepeat = type === 'chinese_input' && details?.action === 'repeat_attempt';
    if (warningMessage && !isChineseRepeat) return;
    if (!bypassGuard && (!cheatGuardReadyRef.current || now < cheatGuardGraceUntilRef.current)) return;
    if (!bypassGuard && now - lastCheatReportAtRef.current < 4_000) return;
    lastCheatReportAtRef.current = now;
    cheatReportInFlightRef.current = true;
    const eventId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${session.id}-${type}-${now}-${Math.random().toString(16).slice(2)}`;
    const payload = {
      sessionId: session.id,
      eventType: type,
      details: { ...(details || {}), eventId, clientTime: new Date().toISOString() },
    };

    const reportByHttp = () =>
      cheatApi.report(payload.sessionId, payload.eventType, payload.details)
        .then((response) => applyCheatReportResult(type, response.data))
        .catch(() => {
          setWarningMessage(getStudentString(locale, 'exam.warningOffline'));
        })
        .finally(() => {
          cheatReportInFlightRef.current = false;
        });

    if (socketRef.current?.connected) {
      socketRef.current.timeout(3000).emit('cheat:report', payload, (err: Error | null, response: any) => {
        if (err) {
          void reportByHttp();
          return;
        }
        applyCheatReportResult(type, response);
        cheatReportInFlightRef.current = false;
      });
      return;
    }
    void reportByHttp();
  }, [session, isPaused, warningMessage, applyCheatReportResult, locale]);

  useEffect(() => {
    userAnswerRef.current = userAnswer;
  }, [userAnswer]);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  useEffect(() => {
    answersByQuestionIdRef.current = answersByQuestionId;
  }, [answersByQuestionId]);

  useEffect(() => {
    const questionId = questions[currentIdx]?.id;
    if (!questionId) {
      setUserAnswer('');
      return;
    }
    setUserAnswer(answersByQuestionIdRef.current[questionId] ?? '');
    setSaveStatus('');
  }, [currentIdx, questions]);

  useEffect(() => {
    if (!session?.id || sessionTelemetryOpenedRef.current === session.id) return;
    sessionTelemetryOpenedRef.current = session.id;
    enqueueTelemetryEvent({
      eventType: 'session_opened',
      questionId: questions[currentIdx]?.id,
      createdAt: new Date().toISOString(),
      payload: {
        examId: Number(examId),
      },
    });
  }, [currentIdx, enqueueTelemetryEvent, examId, questions, session?.id]);

  useEffect(() => {
    const questionId = questions[currentIdx]?.id;
    if (!session?.id || !questionId) return;
    enqueueTelemetryEvent({
      questionId,
      eventType: 'question_viewed',
      createdAt: new Date().toISOString(),
      payload: {
        index: currentIdx,
        type: questions[currentIdx]?.type,
      },
    });
  }, [currentIdx, enqueueTelemetryEvent, questions, session?.id]);

  const clearHiddenCheatTimer = useCallback(() => {
    if (hiddenCheatTimerRef.current !== null) {
      window.clearTimeout(hiddenCheatTimerRef.current);
      hiddenCheatTimerRef.current = null;
    }
  }, []);

  const clearBlurCheatTimer = useCallback(() => {
    if (blurCheatTimerRef.current !== null) {
      window.clearTimeout(blurCheatTimerRef.current);
      blurCheatTimerRef.current = null;
    }
  }, []);

  const handleVisibilityChange = useCallback(() => {
    if (!cheatGuardReadyRef.current) return;
    if (Date.now() < cheatGuardGraceUntilRef.current) return;
    if (pageLeaveRef.current) return;
    if (isInVirtualKeyboardGrace()) return;
    if (document.hidden && session && !isPaused) {
      enqueueTelemetryEvent({
        questionId: questions[currentIdx]?.id,
        eventType: 'page_hidden',
        createdAt: new Date().toISOString(),
      });
      clearHiddenCheatTimer();
      hiddenCheatTimerRef.current = window.setTimeout(() => {
        hiddenCheatTimerRef.current = null;
        if (
          document.hidden &&
          !pageLeaveRef.current &&
          !submittingRef.current &&
          !isInVirtualKeyboardGrace() &&
          !isComposingRef.current &&
          cheatGuardReadyRef.current &&
          Date.now() >= cheatGuardGraceUntilRef.current
        ) {
          reportCheat('tab_switch', { hiddenForMs: getHiddenCheatDelayMs() });
        }
      }, getHiddenCheatDelayMs());
      return;
    }
    if (session && !document.hidden) {
      enqueueTelemetryEvent({
        questionId: questions[currentIdx]?.id,
        eventType: 'page_visible',
        createdAt: new Date().toISOString(),
      });
    }
    clearHiddenCheatTimer();
    armCheatGuard(1500);
  }, [
    armCheatGuard,
    clearHiddenCheatTimer,
    currentIdx,
    enqueueTelemetryEvent,
    getHiddenCheatDelayMs,
    isInVirtualKeyboardGrace,
    isPaused,
    questions,
    reportCheat,
    session,
  ]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !isMobileOrTabletBrowser()) return;

    const updateKeyboardInset = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      setKeyboardInset(inset > 80 ? inset : 0);
      armVirtualKeyboardGrace(inset > 80 ? 12_000 : 9_000);
    };

    viewport.addEventListener('resize', updateKeyboardInset);
    viewport.addEventListener('scroll', updateKeyboardInset);
    updateKeyboardInset();
    return () => {
      viewport.removeEventListener('resize', updateKeyboardInset);
      viewport.removeEventListener('scroll', updateKeyboardInset);
    };
  }, [armVirtualKeyboardGrace]);

  useEffect(() => {
    if (!isMobileOrTabletBrowser()) return;
    const markMobileScrollIntent = () => armVirtualKeyboardGrace(5000);
    window.addEventListener('touchstart', markMobileScrollIntent, { passive: true });
    window.addEventListener('touchmove', markMobileScrollIntent, { passive: true });
    window.addEventListener('scroll', markMobileScrollIntent, { passive: true });
    return () => {
      window.removeEventListener('touchstart', markMobileScrollIntent);
      window.removeEventListener('touchmove', markMobileScrollIntent);
      window.removeEventListener('scroll', markMobileScrollIntent);
    };
  }, [armVirtualKeyboardGrace]);

  useEffect(() => {
    const onPageHide = () => {
      pageLeaveRef.current = true;
      const currentQuestion = questions[currentIdx];
      if (currentQuestion?.id && isWritingQuestion(currentQuestion.type)) {
        const content = String(answersByQuestionIdRef.current[currentQuestion.id] ?? '');
        if (content.trim() && lastSnapshotContentByQuestionRef.current[currentQuestion.id] !== content) {
          enqueueTelemetrySnapshot({
            questionId: currentQuestion.id,
            content,
            snapshotType: 'page_leave',
            capturedAt: new Date().toISOString(),
            writingDurationSeconds: Math.max(0, Math.round((Date.now() - questionEnteredAtRef.current) / 1000)),
            wordCount: countEnglishWords(content),
          });
        }
        stopTypingTelemetry(currentQuestion.id, 'page_leave');
      }
      enqueueTelemetryEvent({
        questionId: currentQuestion?.id,
        eventType: 'page_leave',
        createdAt: new Date().toISOString(),
      });
      void flushTelemetry({ keepalive: true });
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [
    currentIdx,
    enqueueTelemetryEvent,
    enqueueTelemetrySnapshot,
    flushTelemetry,
    questions,
    stopTypingTelemetry,
  ]);

  useEffect(() => {
    // Warn before leaving while answers are still syncing, to avoid data loss.
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasSubmittedRef.current || isPaused) return;
      if (pendingSyncCount === 0) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [pendingSyncCount, isPaused]);

  useEffect(() => {
    // Anti-cheat: Disable shortcuts
    const handleContext = (e: MouseEvent) => e.preventDefault();
    const handleClipboard = (e: ClipboardEvent) => e.preventDefault();
    const handleKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const modifier = e.ctrlKey || e.metaKey;
      if (
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && key === 'i') ||
        (modifier && ['c', 'v', 'x'].includes(key))
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', handleContext);
    document.addEventListener('copy', handleClipboard);
    document.addEventListener('cut', handleClipboard);
    document.addEventListener('paste', handleClipboard);
    document.addEventListener('keydown', handleKey);
    
    return () => {
      document.removeEventListener('contextmenu', handleContext);
      document.removeEventListener('copy', handleClipboard);
      document.removeEventListener('cut', handleClipboard);
      document.removeEventListener('paste', handleClipboard);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  useEffect(() => {
    if (!session || isPaused) return;
    let timeoutId: number | undefined;
    const reportGrammarExtension = (source: string, artifact: string) => {
      if (grammarExtensionReportedRef.current) return;
      const waitMs = cheatGuardGraceUntilRef.current - Date.now();
      if (!cheatGuardReadyRef.current || waitMs > 0) {
        timeoutId = window.setTimeout(() => reportGrammarExtension(source, artifact), Math.max(250, waitMs + 100));
        return;
      }
      grammarExtensionReportedRef.current = true;
      reportCheat('grammar_extension', { source, artifact });
    };

    const initialArtifact = getProhibitedExtensionArtifact();
    if (initialArtifact) {
      reportGrammarExtension('detected_on_mount', initialArtifact);
      return () => {
        if (timeoutId) window.clearTimeout(timeoutId);
      };
    }

    const observer = new MutationObserver(() => {
      const artifact = getProhibitedExtensionArtifact();
      if (artifact) {
        observer.disconnect();
        reportGrammarExtension('mutation_observer', artifact);
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: ['data-new-gr-c-s-check-loaded', 'data-gr-ext-installed', 'class', 'id', 'style'],
    });

    return () => {
      observer.disconnect();
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [session, isPaused, reportCheat]);

  useEffect(() => {
    initExamStartedRef.current = false;
    grammarExtensionReportedRef.current = false;
    chineseInputAttemptRef.current = 0;
    isComposingRef.current = false;
  }, [examId]);

  useEffect(() => {
    if (!student.id) {
      navigate('/student/login');
      return;
    }
    if (sessionStorage.getItem(`exam-input-ready:${student.id}:${examId}`) !== 'true') {
      navigate(`/student/exam/${examId}/intro`, { replace: true });
      return;
    }
    if (initExamStartedRef.current) {
      return;
    }
    initExamStartedRef.current = true;

    const initExam = async () => {
      try {
        const response = await examsApi.start(Number(examId), student.id);
        const { session } = response.data;
        applyExamState(response.data);
        armCheatGuard();
        requestFullscreenSilently();

        // Setup WebSocket（namespace /cheat 掛在 HTTP origin，非 /api 底下）
        const origin = getServerOrigin();
        const studentToken = localStorage.getItem('studentToken');
        const socket = io(`${origin}/cheat`, { 
          withCredentials: true,
          reconnectionAttempts: 5,
          auth: { token: studentToken },
        });
        socketRef.current = socket;
        setExamSocket(socket);

        socket.on('connect_error', () => {
          /* 狀態由 useCheatSocketStatus 顯示於 UI */
        });

        socket.on(`session:${session.id}:resume`, () => {
          cheatReportInFlightRef.current = false;
          lastCheatReportAtRef.current = Date.now();
          armCheatGuard();
          setIsPaused(false);
          setPauseMessage('');
          setWarningMessage('');
          setSession((prev: any) => (prev ? { ...prev, status: 'in_progress' } : prev));
          requestFullscreenSilently();
        });

        socket.on(`session:${session.id}:terminated`, (data) => {
          setSession((prev: any) => (prev ? { ...prev, status: 'submitted' } : prev));
          setSystemMessage({
            title: t('exam.warningTitle'),
            message: data.message || getStudentString(locale, 'exam.pauseForced'),
            redirectTo: '/student/exams',
          });
        });

        socket.on('exam:paused', (data) => {
          setSession((prev: any) => (prev ? { ...prev, status: 'paused' } : prev));
          setIsPaused(true);
          setPauseMessage(data.message);
        });

        socket.on('exam:warning', (data) => {
          setWarningMessage(formatCheatWarningMessage(locale, data?.eventType || '', data));
        });

      } catch (err: any) {
        if (err?.response?.status !== 404) {
          console.error('initExam error:', err);
        }
        setSystemMessage({
          title: getStudentString(locale, 'exam.alertEnterFail'),
          message: err.response?.data?.message || getStudentString(locale, 'exam.alertEnterFail'),
          redirectTo: '/student/exams',
        });
      } finally {
        setLoading(false);
      }
    };

    initExam();

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
      setExamSocket(null);
    };
  }, [applyExamState, armCheatGuard, examId, student.id, navigate, locale, requestFullscreenSilently]);

  useEffect(() => {
    if (!session?.id) return;

    const handlePageShow = () => {
      pageLeaveRef.current = false;
      armCheatGuard();
      void syncExamState().catch(() => {
        /* 狀態同步失敗時，維持既有畫面並交由後續請求處理 */
      });
    };

    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [armCheatGuard, session?.id, syncExamState]);

  useEffect(() => {
    if (!session?.id) return;

    window.history.pushState({ examRoom: true }, '', window.location.href);
    const handlePopState = () => {
      if (Date.now() < cheatGuardGraceUntilRef.current) {
        window.history.pushState({ examRoom: true }, '', window.location.href);
        return;
      }
      if (isInVirtualKeyboardGrace()) {
        window.history.pushState({ examRoom: true }, '', window.location.href);
        return;
      }
      if (!hasSubmittedRef.current && session.status !== 'submitted' && session.status !== 'graded') {
        reportCheat('browser_back');
        window.history.pushState({ examRoom: true }, '', window.location.href);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isInVirtualKeyboardGrace, reportCheat, session]);

  useEffect(() => {
    if (!session) {
      cheatGuardReadyRef.current = false;
      return;
    }
    armCheatGuard();
  }, [armCheatGuard, session]);

  useEffect(() => {
    if (!session || isPaused) return;

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearHiddenCheatTimer();
    };
  }, [clearHiddenCheatTimer, session, isPaused, handleVisibilityChange]);

  useEffect(() => {
    if (!session || isPaused) return;

    const handleWindowBlur = () => {
      if (!cheatGuardReadyRef.current) return;
      if (Date.now() < cheatGuardGraceUntilRef.current) return;
      if (pageLeaveRef.current || submittingRef.current || submitConfirmOpen) return;
      if (isInVirtualKeyboardGrace() || isComposingRef.current) return;
      clearBlurCheatTimer();
      blurCheatTimerRef.current = window.setTimeout(() => {
        blurCheatTimerRef.current = null;
        if (
          !document.hasFocus() &&
          !pageLeaveRef.current &&
          !submittingRef.current &&
          !submitConfirmOpen &&
          !isInVirtualKeyboardGrace() &&
          !isComposingRef.current &&
          cheatGuardReadyRef.current &&
          Date.now() >= cheatGuardGraceUntilRef.current
        ) {
          reportCheat('window_blur', { blurredForMs: 1200 });
        }
      }, 1200);
    };

    const handleWindowFocus = () => {
      clearBlurCheatTimer();
      armCheatGuard(1000);
    };

    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      clearBlurCheatTimer();
    };
  }, [armCheatGuard, clearBlurCheatTimer, isInVirtualKeyboardGrace, isPaused, reportCheat, session, submitConfirmOpen]);

  useEffect(() => {
    if (!session || isPaused || loading || hasSubmittedRef.current) return;
    if (!canUseExamFullscreen()) return;

    const handleFullscreenChange = () => {
      if (document.fullscreenElement) {
        fullscreenActivatedRef.current = true;
        setFullscreenPrompt(null);
        return;
      }
      if (
        !fullscreenActivatedRef.current ||
        pageLeaveRef.current ||
        submittingRef.current ||
        hasSubmittedRef.current ||
        isInVirtualKeyboardGrace() ||
        isPaused ||
        !session ||
        session.status === 'submitted' ||
        session.status === 'graded'
      ) {
        return;
      }
      reportCheat('exit_fullscreen', { action: 'fullscreen_exit', bypassGuard: true });
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [isInVirtualKeyboardGrace, isPaused, loading, reportCheat, session]);

  useEffect(() => {
    if (!examRequiresFullscreen() || warningMessage) return;
    const enforceFullscreen = () => {
      if (!examRequiresFullscreen() || warningMessage) return;
      if (isInVirtualKeyboardGrace()) return;
      if (!document.fullscreenElement) {
        setFullscreenPrompt(fullscreenActivatedRef.current ? 'restore' : 'entry');
      }
    };
    const timer = window.setTimeout(enforceFullscreen, 800);
    const interval = window.setInterval(enforceFullscreen, 2000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [examRequiresFullscreen, isInVirtualKeyboardGrace, warningMessage]);

  useEffect(() => {
    questionEnteredAtRef.current = Date.now();
  }, [currentIdx, questions[currentIdx]?.id]);

  const metricsForQuestion = useCallback((q: Question, text: string) => {
    const timeSpentSeconds = Math.max(0, Math.round((Date.now() - questionEnteredAtRef.current) / 1000));
    const base = { timeSpentSeconds: timeSpentSeconds > 0 ? timeSpentSeconds : undefined };
    if (!isWritingQuestion(q.type)) return base;
    return {
      ...base,
      writingDurationSeconds: Math.max(0, Math.round((Date.now() - questionEnteredAtRef.current) / 1000)),
      wordCount: countEnglishWords(text),
    };
  }, []);

  const buildAllAnswerPayload = useCallback(() => {
    const currentQuestion = questions[currentIdx];
    if (currentQuestion) {
      answersByQuestionIdRef.current = {
        ...answersByQuestionIdRef.current,
        [currentQuestion.id]: userAnswerRef.current,
      };
    }
    return questions.map((q) => {
      const content = String(answersByQuestionIdRef.current[q.id] ?? '');
      return {
        questionId: q.id,
        content,
        ...metricsForQuestion(q, content),
      };
    });
  }, [currentIdx, metricsForQuestion, questions]);

  const saveAnswerAtIndex = useCallback(async (index: number, content: string, options?: { silent?: boolean }) => {
    if (!session?.id || isPaused || loading) return false;
    const q = questions[index];
    if (!q) return false;
    const normalized = String(content ?? '');
    if (lastSavedAnswersRef.current[q.id] === normalized && options?.silent) {
      return true;
    }
    if (!options?.silent) setSaveStatus(getStudentString(locale, 'exam.saving'));
    setConnectionState('syncing');
    // Capture segment before await/re-render so auto-save does not re-accumulate the same seconds.
    const metrics = metricsForQuestion(q, normalized);
    try {
      await examsApi.submitAnswer(
        session.id,
        q.id,
        normalized,
        metrics,
      );
      questionEnteredAtRef.current = Date.now();
      lastSavedAnswersRef.current = {
        ...lastSavedAnswersRef.current,
        [q.id]: normalized,
      };
      pendingQuestionIdsRef.current.delete(q.id);
      persistDraft(answersByQuestionIdRef.current);
      setConnectionState('online');
      setLastSuccessfulSaveAt(Date.now());
      if (!options?.silent) setSaveStatus(getStudentString(locale, 'exam.saved'));
      return true;
    } catch {
      pendingQuestionIdsRef.current.add(q.id);
      persistDraft(answersByQuestionIdRef.current);
      setConnectionState('offline');
      if (!options?.silent) setSaveStatus('');
      if (!options?.silent) {
        setSystemMessage({
          title: getStudentString(locale, 'exam.alertSaveFail'),
          message: getStudentString(locale, 'exam.alertSaveFail'),
        });
      }
      return false;
    }
  }, [isPaused, loading, locale, metricsForQuestion, persistDraft, questions, session?.id]);

  const syncPendingAnswers = useCallback(async (forceAll = false) => {
    if (!session?.id || loading || isPaused || hasSubmittedRef.current) return true;
    const ids = forceAll
      ? questions.map((q) => q.id)
      : Array.from(pendingQuestionIdsRef.current);
    if (ids.length === 0) return true;
    setConnectionState('syncing');
    for (const questionId of ids) {
      const index = questions.findIndex((q) => q.id === questionId);
      if (index < 0) continue;
      const ok = await saveAnswerAtIndex(index, answersByQuestionIdRef.current[questionId] ?? '', { silent: true });
      if (!ok) {
        setConnectionState('offline');
        return false;
      }
    }
    setConnectionState('online');
    setLastSuccessfulSaveAt(Date.now());
    return true;
  }, [isPaused, loading, questions, saveAnswerAtIndex, session?.id]);

  useEffect(() => {
    const handleOnline = () => {
      void syncPendingAnswers(false);
    };
    const handleOffline = () => {
      setConnectionState('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncPendingAnswers]);

  useEffect(() => {
    if (!session?.id || hasSubmittedRef.current) return;
    const intervalId = window.setInterval(() => {
      void flushTelemetry();
    }, 10_000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [flushTelemetry, session?.id]);

  useEffect(() => {
    if (!session?.id || isPaused || loading || hasSubmittedRef.current) return;
    const intervalId = window.setInterval(() => {
      const q = questions[currentIdx];
      if (!q || !isWritingQuestion(q.type)) return;
      const content = String(answersByQuestionIdRef.current[q.id] ?? '');
      if (!content.trim()) return;
      if (lastSnapshotContentByQuestionRef.current[q.id] === content) return;
      enqueueTelemetrySnapshot({
        questionId: q.id,
        content,
        snapshotType: 'interval',
        capturedAt: new Date().toISOString(),
        ...metricsForQuestion(q, content),
      });
    }, 15_000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [
    currentIdx,
    enqueueTelemetrySnapshot,
    isPaused,
    loading,
    metricsForQuestion,
    questions,
    session?.id,
  ]);

  useEffect(() => {
    if (!session?.id || isPaused || loading || hasSubmittedRef.current) return;
    const q = questions[currentIdx];
    if (!q) return;
    if (lastSavedAnswersRef.current[q.id] === userAnswer) {
      setSaveStatus(userAnswer ? getStudentString(locale, 'exam.saved') : '');
      return;
    }

    setSaveStatus(getStudentString(locale, 'exam.unsaved'));
    const id = window.setTimeout(() => {
      void saveAnswerAtIndex(currentIdx, userAnswer, { silent: true }).then((ok) => {
        if (ok) setSaveStatus(getStudentString(locale, 'exam.saved'));
      });
    }, 1500);

    return () => window.clearTimeout(id);
  }, [currentIdx, isPaused, loading, locale, questions, saveAnswerAtIndex, session?.id, userAnswer]);

  const handleSubmitExam = useCallback(async (options?: { auto?: boolean }) => {
    if (!session?.id || hasSubmittedRef.current) return;
    if (isPaused || session.status === 'paused') {
      setIsPaused(true);
      setPauseMessage(getStudentString(locale, 'exam.pauseWaitTeacher'));
      return;
    }
    const isAutoSubmit = options?.auto === true || timeLeft <= 0;
    if (!isAutoSubmit) {
      setSubmitConfirmOpen(true);
      armCheatGuard(3000);
      return;
    }
    armCheatGuard(10_000);
    setSubmitting(true);
    try {
      hasSubmittedRef.current = true;
      const currentQuestion = questions[currentIdx];
      if (currentQuestion?.id) {
        const latestContent = String(answersByQuestionIdRef.current[currentQuestion.id] ?? userAnswerRef.current ?? '');
        if (isWritingQuestion(currentQuestion.type) && latestContent.trim()) {
          enqueueTelemetrySnapshot({
            questionId: currentQuestion.id,
            content: latestContent,
            snapshotType: 'final_submit',
            capturedAt: new Date().toISOString(),
            ...metricsForQuestion(currentQuestion, latestContent),
          });
        }
        enqueueTelemetryEvent({
          questionId: currentQuestion.id,
          eventType: 'final_edit_before_submit',
          createdAt: new Date(lastEditedAtByQuestionRef.current[currentQuestion.id] || Date.now()).toISOString(),
          payload: {
            autoSubmitted: isAutoSubmit,
            wordCount: countEnglishWords(latestContent),
            contentLength: latestContent.length,
          },
        });
        stopTypingTelemetry(currentQuestion.id, 'submit');
      }
      await flushTelemetry();
      const payload = buildAllAnswerPayload();
      await examsApi.submit(session.id, payload);
      try {
        localStorage.removeItem(getDraftStorageKey(session.id));
      } catch {
        /* ignore storage errors */
      }
      try {
        sessionStorage.setItem(
          'examSubmitMeta',
          JSON.stringify({ submittedAt: Date.now(), grading: 'async' }),
        );
      } catch {
        /* ignore storage errors */
      }
      navigate(`/student/result/${examId}`);
    } catch {
      hasSubmittedRef.current = false;
      setSystemMessage({
        title: getStudentString(locale, 'exam.alertSubmitFail'),
        message: getStudentString(locale, 'exam.alertSubmitFail'),
      });
    } finally {
      setSubmitting(false);
    }
  }, [
    armCheatGuard,
    buildAllAnswerPayload,
    currentIdx,
    enqueueTelemetryEvent,
    enqueueTelemetrySnapshot,
    examId,
    flushTelemetry,
    isPaused,
    locale,
    metricsForQuestion,
    navigate,
    questions,
    session,
    stopTypingTelemetry,
    timeLeft,
  ]);

  const confirmSubmitExam = useCallback(async () => {
    setSubmitConfirmOpen(false);
    if (!session?.id || hasSubmittedRef.current) return;
    if (isPaused || session.status === 'paused') {
      setIsPaused(true);
      setPauseMessage(getStudentString(locale, 'exam.pauseWaitTeacher'));
      return;
    }
    armCheatGuard(10_000);
    setSubmitting(true);
    try {
      hasSubmittedRef.current = true;
      const currentQuestion = questions[currentIdx];
      if (currentQuestion?.id) {
        const latestContent = String(answersByQuestionIdRef.current[currentQuestion.id] ?? userAnswerRef.current ?? '');
        if (isWritingQuestion(currentQuestion.type) && latestContent.trim()) {
          enqueueTelemetrySnapshot({
            questionId: currentQuestion.id,
            content: latestContent,
            snapshotType: 'final_submit',
            capturedAt: new Date().toISOString(),
            ...metricsForQuestion(currentQuestion, latestContent),
          });
        }
        enqueueTelemetryEvent({
          questionId: currentQuestion.id,
          eventType: 'final_edit_before_submit',
          createdAt: new Date(lastEditedAtByQuestionRef.current[currentQuestion.id] || Date.now()).toISOString(),
          payload: {
            autoSubmitted: false,
            wordCount: countEnglishWords(latestContent),
            contentLength: latestContent.length,
          },
        });
        stopTypingTelemetry(currentQuestion.id, 'submit');
      }
      await flushTelemetry();
      const payload = buildAllAnswerPayload();
      await examsApi.submit(session.id, payload);
      try {
        localStorage.removeItem(getDraftStorageKey(session.id));
      } catch {
        /* ignore storage errors */
      }
      try {
        sessionStorage.setItem(
          'examSubmitMeta',
          JSON.stringify({ submittedAt: Date.now(), grading: 'async' }),
        );
      } catch {
        /* ignore storage errors */
      }
      navigate(`/student/result/${examId}`);
    } catch {
      hasSubmittedRef.current = false;
      setSystemMessage({
        title: getStudentString(locale, 'exam.alertSubmitFail'),
        message: getStudentString(locale, 'exam.alertSubmitFail'),
      });
    } finally {
      setSubmitting(false);
    }
  }, [
    armCheatGuard,
    buildAllAnswerPayload,
    currentIdx,
    enqueueTelemetryEvent,
    enqueueTelemetrySnapshot,
    examId,
    flushTelemetry,
    isPaused,
    locale,
    metricsForQuestion,
    navigate,
    questions,
    session,
    stopTypingTelemetry,
  ]);

  const cancelSubmitExam = useCallback(() => {
    setSubmitConfirmOpen(false);
    armCheatGuard(3000);
  }, [armCheatGuard]);

  useEffect(() => {
    if (loading || !session?.id) return;
    const tick = () => {
      const deadline = examDeadlineRef.current;
      if (deadline !== null) setTimeLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [loading, session?.id]);

  useEffect(() => {
    if (timeLeft !== 0 || !session || loading || isPaused || hasSubmittedRef.current) return;
    void handleSubmitExam({ auto: true });
  }, [timeLeft, session, loading, isPaused, handleSubmitExam]);

  const handleSaveCurrent = async () => {
    if (isPaused || session?.status === 'paused') {
      setIsPaused(true);
      setPauseMessage(getStudentString(locale, 'exam.pauseWaitTeacher'));
      return;
    }
    setSubmitting(true);
    try {
      await saveAnswerAtIndex(currentIdx, userAnswer);
    } finally {
      setSubmitting(false);
    }
  };

  const goToQuestion = async (nextIndex: number) => {
    if (questionChangingRef.current || submittingRef.current || hasSubmittedRef.current) return;
    if (isPaused || session?.status === 'paused') {
      setIsPaused(true);
      setPauseMessage(getStudentString(locale, 'exam.pauseWaitTeacher'));
      return;
    }
    if (nextIndex < 0 || nextIndex >= questions.length) return;
    if (session?.exam?.kind !== 'practice' && session?.startedAt && questions.every((question) => question.timeLimit)) {
      const elapsedMinutes = Math.max(0, (Date.now() - new Date(session.startedAt).getTime()) / 60000);
      let cumulative = 0;
      const activeIndex = questions.findIndex((question) => {
        cumulative += question.timeLimit ?? 0;
        return elapsedMinutes < cumulative;
      });
      if (activeIndex >= 0 && nextIndex !== activeIndex) return;
    }
    questionChangingRef.current = true;
    setQuestionChanging(true);
    try {
      armCheatGuard(3000);
      const previousIndex = currentIdx;
      const previousAnswer = userAnswer;
      const previousQuestion = questions[previousIndex];
      const nextQuestion = questions[nextIndex];
      if (previousQuestion?.id) {
        const previousContent = String(answersByQuestionIdRef.current[previousQuestion.id] ?? previousAnswer ?? '');
        if (isWritingQuestion(previousQuestion.type) && previousContent.trim() && lastSnapshotContentByQuestionRef.current[previousQuestion.id] !== previousContent) {
          enqueueTelemetrySnapshot({
            questionId: previousQuestion.id,
            content: previousContent,
            snapshotType: 'question_switch',
            capturedAt: new Date().toISOString(),
            ...metricsForQuestion(previousQuestion, previousContent),
          });
        }
        stopTypingTelemetry(previousQuestion.id, 'question_switch');
      }
      enqueueTelemetryEvent({
        questionId: previousQuestion?.id,
        eventType: 'question_switched',
        createdAt: new Date().toISOString(),
        payload: {
          fromQuestionId: previousQuestion?.id,
          toQuestionId: nextQuestion?.id,
          fromIndex: previousIndex,
          toIndex: nextIndex,
        },
      });
      // Save previous question timing before switching so the segment clock stays accurate.
      const saved = await saveAnswerAtIndex(previousIndex, previousAnswer, { silent: true });
      if (!saved) setSaveStatus(getStudentString(locale, 'exam.unsaved'));
      setCurrentIdx(nextIndex);
      window.scrollTo(0, 0);
    } finally {
      questionChangingRef.current = false;
      setQuestionChanging(false);
    }
  };

  const handleNext = async () => {
    if (currentIdx >= questions.length - 1) {
      await handleSubmitExam();
      return;
    }
    await goToQuestion(currentIdx + 1);
  };

  const handlePrevious = async () => {
    await goToQuestion(currentIdx - 1);
  };

  const questionDeadlineMs = session?.exam?.kind !== 'practice' && session?.startedAt && questions.length > 0 && questions.every((question) => question.timeLimit)
    ? new Date(session.startedAt).getTime() + questions.slice(0, currentIdx + 1).reduce((sum, question) => sum + (question.timeLimit ?? 0), 0) * 60000
    : null;
  const questionTimeLeft = questionDeadlineMs === null ? null : Math.max(0, Math.ceil((questionDeadlineMs - clockNow) / 1000));

  useEffect(() => {
    if (!session || isPaused || loading) return;
    const timer = window.setInterval(() => setClockNow(Date.now() + serverClockOffsetRef.current), 1000);
    return () => window.clearInterval(timer);
  }, [session, isPaused, loading]);

  useEffect(() => {
    if (questionTimeLeft !== 0 || !session || isPaused || loading || submitting || hasSubmittedRef.current || timeLeft <= 0) return;
    if (advancingExpiredQuestionRef.current === currentIdx) return;
    advancingExpiredQuestionRef.current = currentIdx;
    if (currentIdx >= questions.length - 1) {
      void handleSubmitExam({ auto: true });
      return;
    }
    void goToQuestion(currentIdx + 1);
  }, [questionTimeLeft, currentIdx, questions.length, session, isPaused, loading, submitting, timeLeft]);

  const updateCurrentAnswer = (nextValue: string, options?: { skipChineseCheck?: boolean }) => {
    const q = questions[currentIdx];
    let valueToStore = nextValue;
    let chineseAction: 'first_warning' | 'repeat_attempt' | null = null;

    if (isWritingQuestion(q?.type) && q?.type !== 'chinese_writing' && !options?.skipChineseCheck && !isComposingRef.current && hasChineseCharacters(nextValue)) {
      valueToStore = removeChineseCharacters(nextValue);
      chineseInputAttemptRef.current += 1;
      chineseAction = chineseInputAttemptRef.current === 1 ? 'first_warning' : 'repeat_attempt';
    }

    setUserAnswer(valueToStore);
    if (q) {
      lastEditedAtByQuestionRef.current[q.id] = Date.now();
      if (isWritingQuestion(q.type) && activeTypingQuestionIdRef.current !== q.id) {
        activeTypingQuestionIdRef.current = q.id;
        enqueueTelemetryEvent({
          questionId: q.id,
          eventType: 'typing_started',
          createdAt: new Date().toISOString(),
          payload: {
            wordCount: countEnglishWords(valueToStore),
            contentLength: valueToStore.length,
          },
        });
      }
      if (typingStopTimerRef.current !== null) {
        window.clearTimeout(typingStopTimerRef.current);
      }
      if (isWritingQuestion(q.type)) {
        typingStopTimerRef.current = window.setTimeout(() => {
          stopTypingTelemetry(q.id, 'idle');
        }, 2500);
      }
      const nextAnswers = { ...answersByQuestionIdRef.current, [q.id]: valueToStore };
      answersByQuestionIdRef.current = nextAnswers;
      pendingQuestionIdsRef.current.add(q.id);
      persistDraft(nextAnswers);
      setAnswersByQuestionId(nextAnswers);
    }
    if (chineseAction) {
      reportCheat('chinese_input', { questionId: q?.id, action: chineseAction });
    }
  };

  const handleWritingChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const isComposing =
      isComposingRef.current ||
      Boolean((event.nativeEvent as InputEvent | undefined)?.isComposing);
    updateCurrentAnswer(event.target.value, { skipChineseCheck: isComposing });
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (event: React.CompositionEvent<HTMLTextAreaElement>) => {
    isComposingRef.current = false;
    updateCurrentAnswer(event.currentTarget.value);
  };

  const handleWritingFocus = () => {
    lastEditableFocusAtRef.current = Date.now();
    armVirtualKeyboardGrace(12_000);
  };

  const handleWritingBlur = () => {
    armVirtualKeyboardGrace(10_000);
  };

  const blockClipboardOrContext = (event: React.ClipboardEvent | React.MouseEvent) => {
    event.preventDefault();
  };

  const handleSelectionChange = (val: string, multi: boolean) => {
    if (multi) {
      const current = userAnswer ? userAnswer.split(',') : [];
      const updated = current.includes(val) 
        ? current.filter(v => v !== val) 
        : [...current, val];
      updateCurrentAnswer(updated.sort().join(','));
    } else {
      updateCurrentAnswer(val);
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const answerPreviewForQuestion = (question: Question) => {
    const raw =
      question.id === q?.id
        ? userAnswer
        : String(answersByQuestionId[question.id] ?? '');
    if (!raw.trim()) return null;
    if (question.type === 'email_writing') {
      const parts = parseEmailAnswer(raw);
      if (!parts.to.trim() && !parts.subject.trim() && !parts.body.trim()) {
        return null;
      }
      return [
        `${t('exam.emailTo')}: ${parts.to.trim() || '—'}`,
        `${t('exam.emailSubject')}: ${parts.subject.trim() || '—'}`,
        '',
        parts.body || '—',
      ].join('\n');
    }
    if (question.type !== 'multiple_choice' && question.type !== 'multiple_selection') {
      return raw;
    }
    return selectedChoiceText(raw, question.options);
  };

  const closeSystemMessage = () => {
    const redirectTo = systemMessage?.redirectTo;
    setSystemMessage(null);
    if (redirectTo) {
      navigate(redirectTo);
    }
  };

  const systemMessageModal = systemMessage ? (
    <dialog ref={systemDialog} className="card modal-card modal-card--sm exam-system-dialog text-center"
      aria-labelledby="exam-system-title" aria-describedby="exam-system-description"
      onCancel={event => { event.preventDefault(); closeSystemMessage(); }}>
      <AlertTriangle size={44} aria-hidden="true" className="text-warning mb-md" />
      <h2 id="exam-system-title" className="mb-sm">{systemMessage.title}</h2>
      <p id="exam-system-description" className="text-secondary mb-lg text-pre-wrap">{systemMessage.message}</p>
      <button type="button" className="btn btn-primary w-full" onClick={closeSystemMessage}>
        {t('exam.warningConfirm')}
      </button>
    </dialog>
  ) : null;

  if (loading || (!session && systemMessage)) {
    return (
      <main className="flex flex-col items-center justify-center min-h-screen gap-md">
        <h1>{locale === 'en' ? 'Exam room' : '測驗作答'}</h1>
        {systemMessageModal}
        {loading && <p role="status">{t('exam.loading')}</p>}
      </main>
    );
  }

  if (isPaused) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-alt">
        <div className="card modal-card modal-card--md text-center">
          <div className="flex justify-center text-warning mb-lg">
            <AlertTriangle size={64} />
          </div>
          <h2 className="mb-md">{t('exam.pausedTitle')}</h2>
          <p className="mb-lg text-secondary">{pauseMessage || t('exam.pauseDefault')}</p>
          <div className="alert alert-warning">{t('exam.pauseKeepOpen')}</div>
        </div>
      </div>
    );
  }

  const q = questions[currentIdx];
  const previews = submitConfirmOpen ? questions.map(answerPreviewForQuestion) : [];
  const unanswered = previews.flatMap((answer, index) => answer === null ? [index + 1] : []);
  const secondsSinceSave = lastSuccessfulSaveAt
    ? Math.max(0, Math.round((Date.now() - lastSuccessfulSaveAt) / 1000))
    : null;
  const connectionTitle =
    connectionState === 'online'
      ? secondsSinceSave === null
        ? t('exam.connectionReady')
        : t('exam.connectionOnline', { seconds: secondsSinceSave })
      : connectionState === 'syncing'
        ? t('exam.connectionSyncing')
        : t('exam.connectionOffline');

  return (
    <div className="page bg-alt writing-room">
      {systemMessageModal}
      {(warningMessage || fullscreenPrompt) && !isPaused ? (
        <div
          ref={warningDialogRef}
          className="modal-overlay exam-modal-overlay"
          style={{
            zIndex: 2147483647,
            pointerEvents: 'auto',
          }}
          onClick={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key !== 'Tab') return;
            const controls = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-warning-title"
          aria-describedby="exam-warning-body"
        >
          <div className="card modal-card modal-card--sm text-center">
            <div className="flex justify-center text-warning mb-md">
              <AlertTriangle size={48} />
            </div>
            <h3 id="exam-warning-title" className="mb-sm">
              {fullscreenPrompt === 'restore'
                ? t('exam.fullscreenRequiredTitle')
                : fullscreenPrompt === 'entry'
                  ? t('exam.fullscreenEnterTitle')
                  : t('exam.warningTitle')}
            </h3>
            <p id="exam-warning-body" className="text-secondary mb-lg">
              {fullscreenPrompt === 'restore'
                ? t('exam.fullscreenRequiredMessage')
                : fullscreenPrompt === 'entry'
                  ? t('exam.fullscreenEnterMessage')
                  : warningMessage}
            </p>
            <button
              className="btn btn-primary w-full"
              onClick={() => {
                if (fullscreenPrompt) {
                  requestFullscreenSilently();
                  return;
                }
                setWarningMessage('');
                if (examRequiresFullscreen() && !document.fullscreenElement) {
                  setFullscreenPrompt(fullscreenActivatedRef.current ? 'restore' : 'entry');
                }
              }}
            >
              {fullscreenPrompt === 'restore'
                ? t('exam.fullscreenRequiredAction')
                : fullscreenPrompt === 'entry'
                  ? t('exam.fullscreenEnterAction')
                  : t('exam.warningConfirm')}
            </button>
            {fullscreenPrompt && <>
              <p className="text-sm text-secondary mt-md">{locale === 'en' ? 'The original deadline still applies. If fullscreen cannot be restored, save and return to the exam list, then contact your teacher.' : '計時仍依原截止時間進行。若無法恢復全螢幕，可儲存並返回考卷列表，再向老師反映。'}</p>
              <button className="btn btn-secondary w-full" disabled={submitting} onClick={async () => {
                const saved = await saveAnswerAtIndex(currentIdx, userAnswerRef.current ?? '', { silent: true });
                if (!saved) return;
                await flushTelemetry();
                pageLeaveRef.current = true;
                navigate('/student/exams');
              }}>{locale === 'en' ? 'Save and return to exam list' : '儲存並返回考卷列表'}</button>
            </>}
          </div>
        </div>
      ) : null}
      {submitConfirmOpen && !isPaused ? (
        <div
          className="modal-overlay exam-modal-overlay"
          style={{
            zIndex: 2147483646,
            pointerEvents: 'auto',
          }}
          onClick={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key !== 'Tab') return;
            const controls = event.currentTarget.querySelectorAll<HTMLElement>('[tabindex="0"], button:not(:disabled)');
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-confirm-title"
          aria-describedby="submit-confirm-summary submit-confirm-hint"
        >
          <div className="card modal-card modal-card--lg writing-review">
            <h3 id="submit-confirm-title">{t('exam.submitPreviewTitle')}</h3>
            <div id="submit-confirm-summary" className="writing-review__summary">
              <strong>{t('exam.progressLabel', { answered: previews.length - unanswered.length, total: previews.length })}</strong>
              <span role="timer" aria-live="off">
                {t('exam.timeLeftTotal')} {formatTime(timeLeft)}
                {questionTimeLeft !== null ? ` · ${t('exam.timeLeftQuestion')} ${formatTime(questionTimeLeft)}` : ''}
              </span>
              {unanswered.length > 0 && (
                <strong className="writing-review__missing">
                  {t('exam.unansweredSummary', { count: unanswered.length, numbers: unanswered.join(', ') })}
                </strong>
              )}
            </div>
            <div className="writing-review__answers" tabIndex={0} role="region" aria-label={t('exam.submitPreviewAnswer')}>
              {questions.map((question, index) => (
                <div key={question.id}>
                  <div className="font-bold mb-xs">
                    {t('exam.submitPreviewQuestion')} {index + 1}
                  </div>
                  <div className="text-sm text-pre-wrap mb-sm">
                    {question.content || ''}
                  </div>
                  <div className="text-sm text-secondary mb-xs">{t('exam.submitPreviewAnswer')}</div>
                  <div className="text-pre-wrap">
                    {previews[index] ?? <strong className="writing-review__missing">{t('exam.submitPreviewEmpty')}</strong>}
                  </div>
                </div>
              ))}
            </div>
            <p id="submit-confirm-hint" className="text-sm text-secondary">{t('exam.submitPreviewHint')}</p>
            <div className="flex flex-wrap justify-end gap-sm">
              <button
                type="button"
                ref={reviewCancelRef}
                className="btn btn-secondary"
                disabled={submitting || questionChanging}
                onClick={cancelSubmitExam}
              >
                {t('exam.confirmSubmitCancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting || questionChanging}
                onClick={() => {
                  void confirmSubmitExam();
                }}
              >
                {submitting ? t('exam.saving') : t('exam.confirmSubmitAction')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="container" style={{ paddingTop: '0.5rem' }}>
        <div
          role="status"
          data-testid="exam-ws-status"
          className={`text-sm ${wsStatus === 'connected' ? 'text-secondary' : 'alert alert-warning'}`}
        >
          {getStudentExamSocketLine(locale, wsStatus)}
        </div>
      </div>
      <div className="header" style={{ position: 'relative' }}>
        <div className="container header-inner exam-room-bar">
          <div className="flex items-center gap-lg min-w-0">
            <span className="badge badge-primary">{t('exam.inProgress')}</span>
            {session ? (
              <span className="min-w-0" style={{ fontWeight: 600, lineHeight: 1.35 }}>
                {session.exam?.title || t('exam.loading')}
              </span>
            ) : (
              <span style={{ fontWeight: 600 }}>{t('exam.loading')}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-md shrink-0">
            <span
              className={`connection-light connection-light--${connectionState}`}
              title={connectionTitle}
              role="img"
              aria-label={connectionTitle}
            />
            <div className="exam-room-timers text-lg font-bold tabular-nums" role="timer" aria-live="off">
              <span className={timeLeft < 60 ? 'text-danger' : ''}>{t('exam.timeLeftTotal')}：{formatTime(timeLeft)}</span>
              {questionTimeLeft !== null && <span className={questionTimeLeft < 60 ? 'text-danger' : ''}>{t('exam.timeLeftQuestion')}：{formatTime(questionTimeLeft)}</span>}
            </div>
          </div>
        </div>
      </div>

      {questions.length > 1 ? (
        <div className="exam-steps" role="group" aria-label={locale === 'en' ? 'Question progress' : '作答進度'}>
          <p className="exam-steps__label" aria-live="polite">
            {locale === 'en' ? `Question ${currentIdx + 1} of ${questions.length}` : `第 ${currentIdx + 1} 題，共 ${questions.length} 題`}
          </p>
          <ol className="exam-steps__bar">
            {questions.map((item, i) => {
              const answered = hasAnswerContent(i === currentIdx ? userAnswer : answersByQuestionId[item.id]);
              return (
                <li key={item.id}
                  data-state={i === currentIdx ? 'current' : answered ? 'done' : 'todo'}
                  aria-current={i === currentIdx ? 'step' : undefined}
                  aria-label={locale === 'en'
                    ? `Question ${i + 1}, ${answered ? 'answered' : 'unanswered'}`
                    : `第 ${i + 1} 題，${answered ? '已作答' : '未作答'}`} />
              );
            })}
          </ol>
        </div>
      ) : null}

      <div className="container content py-xl exam-room-content" style={{ paddingBottom: 'max(var(--space-xl), env(safe-area-inset-bottom, 0px))' }}>
        <div className={`mx-auto w-full exam-panel${isWritingQuestion(q?.type) ? ' exam-panel--writing' : ' card'}`}>
          {isWritingQuestion(q?.type) && q ? (
            <>
            <WritingExamWorkspace
              question={q}
              questionIndex={currentIdx}
              totalQuestions={questions.length}
              userAnswer={userAnswer}
              wordCount={countEnglishWords(userAnswer)}
              imageSrc={getQuestionImageSrc(q.imageUrl)}
              locale={locale}
              submitting={submitting || questionChanging}
              placeholder={t(
                isWritingQuestionType(q.type) ? writingPlaceholderI18nKey(q.type) : 'exam.writingPlaceholder',
              )}
              onChange={handleWritingChange}
              onFocus={handleWritingFocus}
              onBlur={handleWritingBlur}
              onCompositionStart={handleCompositionStart}
              onCompositionEnd={handleCompositionEnd}
              onCopy={blockClipboardOrContext}
              onCut={blockClipboardOrContext}
              onPaste={blockClipboardOrContext}
              onContextMenu={blockClipboardOrContext}
            />
              <ExamAdvice key={q.id} sessionId={session.id} questionId={q.id} answer={userAnswer} en={locale === 'en'} />
            </>
          ) : (
            <>
              <div className="mb-2xl">
                <h3 className="mb-lg">{t('exam.question', { n: currentIdx + 1 })}</h3>

                <QuestionRichContent
                  content={q?.content}
                  contentHtml={q?.contentHtml}
                  className="mb-xl text-lg font-medium question-rich-content question-rich-content--exam"
                />
                {q?.imageUrl && (
                  <figure className="exam-question-image">
                    <img
                      src={getQuestionImageSrc(q.imageUrl)}
                      alt={q.imageAlt || 'Question image'}
                      loading="eager"
                      decoding="async"
                    />
                    {q.imageAlt && <figcaption>{q.imageAlt}</figcaption>}
                  </figure>
                )}
              </div>

              <div className="form-group mb-2xl">
                {q?.type === 'multiple_choice' || q?.type === 'multiple_selection' ? (
                  <ChoiceQuestionOptions
                    options={q.options ?? []}
                    multiple={q.type === 'multiple_selection'}
                    label={t('exam.question', { n: currentIdx + 1 })}
                    selection={userAnswer}
                    disabled={submitting || questionChanging}
                    onSelect={letter => handleSelectionChange(letter, q.type === 'multiple_selection')}
                  />
                ) : null}
              </div>
            </>
          )}

          <div
            className="exam-actions-bar flex flex-col-reverse gap-md sm:flex-row sm:flex-wrap justify-between items-stretch sm:items-center"
            style={{ '--keyboard-inset': `${keyboardInset}px` } as React.CSSProperties}
          >
            <div role="status" className="writing-room__save text-sm text-secondary self-center sm:self-auto">
              {connectionState === 'offline' ? <strong className="text-danger">{connectionTitle}</strong>
                : connectionState === 'syncing' ? t('exam.saving')
                : pendingSyncCount === 0 && saveStatus}
              {pendingSyncCount > 0 ? (
                <span>{t('exam.pendingSync', { count: pendingSyncCount })}</span>
              ) : null}
            </div>
            <ExamQuestionNavButtons
              previousLabel={t('exam.previous')}
              nextLabel={currentIdx === questions.length - 1 ? t('exam.submit') : t('exam.next')}
              onPrevious={handlePrevious}
              onNext={handleNext}
              previousDisabled={submitting || questionChanging || currentIdx === 0 || questionTimeLeft !== null}
              nextDisabled={submitting || questionChanging || (questionTimeLeft !== null && currentIdx < questions.length - 1)}
              showNextArrow={currentIdx < questions.length - 1}
              nextContent={
                submitting ? <div className="spinner" /> : undefined
              }
              middle={
                <>
                  <button
                    type="button"
                    className="btn btn-secondary exam-nav-btn"
                    onClick={handleSaveCurrent}
                    disabled={submitting || questionChanging}
                  >
                    {submitting ? <div className="spinner" /> : t('exam.saveAnswer')}
                  </button>
                  {/* Pre/post tests can be handed in before the last question; the confirm dialog lists unanswered ones. */}
                  {session?.exam?.kind !== 'practice' && currentIdx < questions.length - 1 ? (
                    <button
                      type="button"
                      className="btn btn-secondary exam-nav-btn"
                      onClick={() => void handleSubmitExam()}
                      disabled={submitting || questionChanging}
                    >
                      {t('exam.submitEarly')}
                    </button>
                  ) : null}
                </>
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExamRoom;
