import { useCallback, useEffect, useRef } from 'react';
import { WRITING_TASK_EVENTS } from '../writing/writingTelemetryEvents';
import { useTelemetryQueue } from './useTelemetryQueue';

type ActiveZone =
  | { kind: 'prompt' }
  | { kind: 'hint'; level: number }
  | { kind: 'ai_revision_feedback'; aiUsageLogId?: number }
  | { kind: 'final_feedback'; aiUsageLogId?: number };

type UseWritingTaskTelemetryOptions = {
  sessionId: number | undefined;
  questionId: number | undefined;
  questionType?: string;
  orderNum?: number;
  promptZoneRef: React.RefObject<HTMLElement | null>;
};

function nowIso() {
  return new Date().toISOString();
}

export function useWritingTaskTelemetry({
  sessionId,
  questionId,
  questionType,
  orderNum,
  promptZoneRef,
}: UseWritingTaskTelemetryOptions) {
  const { enqueueEvent, flushTelemetry } = useTelemetryQueue(sessionId);
  const activeZoneRef = useRef<ActiveZone | null>(null);
  const zoneStartedAtRef = useRef<number | null>(null);
  const corpusStartedAtRef = useRef<number | null>(null);
  const firstTypingRecordedRef = useRef(false);
  const taskStartedRef = useRef(false);
  const openHintLevelRef = useRef<number | null>(null);
  const revisionTrackingRef = useRef(false);
  const revisionCountRef = useRef(0);
  const lastRevisionTextRef = useRef('');
  const revisionBurstTimerRef = useRef<number | null>(null);

  const flushRevisionBurst = useCallback(() => {
    if (!questionId || revisionCountRef.current <= 0) return;
    enqueueEvent({
      questionId,
      eventType: WRITING_TASK_EVENTS.REVISION_BURST,
      createdAt: nowIso(),
      payload: { count: revisionCountRef.current },
    });
    revisionCountRef.current = 0;
  }, [enqueueEvent, questionId]);

  const closeActiveZone = useCallback(() => {
    const zone = activeZoneRef.current;
    const startedAt = zoneStartedAtRef.current;
    if (!zone || startedAt == null || !questionId) {
      activeZoneRef.current = null;
      zoneStartedAtRef.current = null;
      return;
    }
    const durationMs = Math.max(0, Date.now() - startedAt);
    if (zone.kind === 'prompt') {
      enqueueEvent({
        questionId,
        eventType: WRITING_TASK_EVENTS.PROMPT_ZONE_LEAVE,
        createdAt: nowIso(),
        payload: { durationMs },
      });
    } else if (zone.kind === 'hint') {
      enqueueEvent({
        questionId,
        eventType: WRITING_TASK_EVENTS.HINT_CLOSE,
        createdAt: nowIso(),
        payload: { level: zone.level, durationMs },
      });
      if (openHintLevelRef.current === zone.level) {
        openHintLevelRef.current = null;
      }
    } else if (zone.kind === 'ai_revision_feedback') {
      enqueueEvent({
        questionId,
        eventType: WRITING_TASK_EVENTS.AI_REVISION_FEEDBACK_CLOSE,
        createdAt: nowIso(),
        payload: { durationMs, aiUsageLogId: zone.aiUsageLogId },
      });
    } else if (zone.kind === 'final_feedback') {
      enqueueEvent({
        questionId,
        eventType: WRITING_TASK_EVENTS.FINAL_FEEDBACK_CLOSE,
        createdAt: nowIso(),
        payload: { durationMs, aiUsageLogId: zone.aiUsageLogId },
      });
    }
    activeZoneRef.current = null;
    zoneStartedAtRef.current = null;
  }, [enqueueEvent, questionId]);

  const openZone = useCallback(
    (zone: ActiveZone) => {
      if (!questionId) return;
      closeActiveZone();
      activeZoneRef.current = zone;
      zoneStartedAtRef.current = Date.now();
      if (zone.kind === 'prompt') {
        enqueueEvent({
          questionId,
          eventType: WRITING_TASK_EVENTS.PROMPT_ZONE_ENTER,
          createdAt: nowIso(),
        });
      } else if (zone.kind === 'hint') {
        openHintLevelRef.current = zone.level;
        enqueueEvent({
          questionId,
          eventType: WRITING_TASK_EVENTS.HINT_OPEN,
          createdAt: nowIso(),
          payload: { level: zone.level },
        });
      } else if (zone.kind === 'ai_revision_feedback') {
        enqueueEvent({
          questionId,
          eventType: WRITING_TASK_EVENTS.AI_REVISION_FEEDBACK_OPEN,
          createdAt: nowIso(),
          payload: { aiUsageLogId: zone.aiUsageLogId },
        });
      } else if (zone.kind === 'final_feedback') {
        enqueueEvent({
          questionId,
          eventType: WRITING_TASK_EVENTS.FINAL_FEEDBACK_OPEN,
          createdAt: nowIso(),
          payload: { aiUsageLogId: zone.aiUsageLogId },
        });
      }
    },
    [closeActiveZone, enqueueEvent, questionId],
  );

  const startTask = useCallback(() => {
    if (!questionId || taskStartedRef.current) return;
    taskStartedRef.current = true;
    firstTypingRecordedRef.current = false;
    revisionTrackingRef.current = false;
    revisionCountRef.current = 0;
    lastRevisionTextRef.current = '';
    enqueueEvent({
      questionId,
      eventType: WRITING_TASK_EVENTS.TASK_START,
      createdAt: nowIso(),
      payload: { type: questionType, orderNum },
    });
  }, [enqueueEvent, orderNum, questionId, questionType]);

  // The corpus panel is independent of the single active zone: it has its own open time and its own two events.
  const openCorpus = useCallback(() => {
    if (!questionId) return;
    corpusStartedAtRef.current = Date.now();
    enqueueEvent({ questionId, eventType: WRITING_TASK_EVENTS.CORPUS_OPEN, createdAt: nowIso() });
  }, [enqueueEvent, questionId]);

  const closeCorpus = useCallback(() => {
    const startedAt = corpusStartedAtRef.current;
    corpusStartedAtRef.current = null;
    if (startedAt == null || !questionId) return;
    enqueueEvent({
      questionId,
      eventType: WRITING_TASK_EVENTS.CORPUS_CLOSE,
      createdAt: nowIso(),
      payload: { durationMs: Math.max(0, Date.now() - startedAt) },
    });
  }, [enqueueEvent, questionId]);

  const endTask = useCallback(
    async (reason: 'next_question' | 'prev_question' | 'leave') => {
      if (!questionId || !taskStartedRef.current) return;
      flushRevisionBurst();
      closeActiveZone();
      // Closed here, before task_end and the final flush, so the close event is never lost or sent after the end.
      closeCorpus();
      enqueueEvent({
        questionId,
        eventType: WRITING_TASK_EVENTS.TASK_END,
        createdAt: nowIso(),
        payload: { reason },
      });
      taskStartedRef.current = false;
      firstTypingRecordedRef.current = false;
      revisionTrackingRef.current = false;
      await flushTelemetry({ keepalive: true });
    },
    [closeActiveZone, closeCorpus, enqueueEvent, flushRevisionBurst, flushTelemetry, questionId],
  );

  const recordFirstTyping = useCallback(
    (wordCount = 0) => {
      if (!questionId || firstTypingRecordedRef.current) return;
      firstTypingRecordedRef.current = true;
      enqueueEvent({
        questionId,
        eventType: WRITING_TASK_EVENTS.FIRST_TYPING,
        createdAt: nowIso(),
        payload: { wordCount },
      });
    },
    [enqueueEvent, questionId],
  );

  const beginRevisionTracking = useCallback((draftText: string) => {
    revisionTrackingRef.current = true;
    revisionCountRef.current = 0;
    lastRevisionTextRef.current = draftText;
  }, []);

  const recordRevisionEdit = useCallback(
    (nextText: string) => {
      if (!revisionTrackingRef.current || !questionId) return;
      if (nextText === lastRevisionTextRef.current) return;
      lastRevisionTextRef.current = nextText;
      revisionCountRef.current += 1;
      if (revisionBurstTimerRef.current) window.clearTimeout(revisionBurstTimerRef.current);
      revisionBurstTimerRef.current = window.setTimeout(() => {
        flushRevisionBurst();
      }, 2500);
    },
    [flushRevisionBurst, questionId],
  );

  const getRevisionCountAfterAi = useCallback(() => revisionCountRef.current, []);

  const recordAiRevisionSubmit = useCallback(
    (payload: {
      wordCount: number;
      contentLength: number;
      content?: string;
      attempt?: number;
    }) => {
      if (!questionId) return;
      enqueueEvent({
        questionId,
        eventType: WRITING_TASK_EVENTS.AI_REVISION_SUBMIT,
        createdAt: nowIso(),
        payload,
      });
      // Revision-edit timing starts after feedback is received (caller invokes beginRevisionTracking).
    },
    [enqueueEvent, questionId],
  );

  const recordAiScoreSubmit = useCallback(
    (payload: {
      wordCount: number;
      aiUsageLogId?: number;
      content?: string;
      revisionCountAfterAi?: number;
      changedWordsCount?: number;
      addedWordsCount?: number;
      deletedWordsCount?: number;
      wordCountChange?: number;
      sentenceCountChange?: number;
      revisionDistance?: number;
      draft1WordCount?: number;
      rubricSubscores?: unknown;
    }) => {
      if (!questionId) return;
      flushRevisionBurst();
      enqueueEvent({
        questionId,
        eventType: WRITING_TASK_EVENTS.AI_SCORE_SUBMIT,
        createdAt: nowIso(),
        payload: {
          ...payload,
          revisionCountAfterAi:
            payload.revisionCountAfterAi ?? getRevisionCountAfterAi(),
        },
      });
      revisionTrackingRef.current = false;
    },
    [enqueueEvent, flushRevisionBurst, getRevisionCountAfterAi, questionId],
  );

  const openHint = useCallback(
    (level: number) => {
      openZone({ kind: 'hint', level });
    },
    [openZone],
  );

  const closeHint = useCallback(() => {
    if (activeZoneRef.current?.kind === 'hint') {
      closeActiveZone();
    }
  }, [closeActiveZone]);

  const openRevisionFeedback = useCallback(
    (aiUsageLogId?: number) => {
      openZone({ kind: 'ai_revision_feedback', aiUsageLogId });
    },
    [openZone],
  );

  const closeRevisionFeedback = useCallback(() => {
    if (activeZoneRef.current?.kind === 'ai_revision_feedback') {
      closeActiveZone();
    }
  }, [closeActiveZone]);

  const openFinalFeedback = useCallback(
    (aiUsageLogId?: number) => {
      openZone({ kind: 'final_feedback', aiUsageLogId });
    },
    [openZone],
  );

  const closeFinalFeedback = useCallback(() => {
    if (activeZoneRef.current?.kind === 'final_feedback') {
      closeActiveZone();
    }
  }, [closeActiveZone]);

  // Switching question or unmounting while the corpus is still open closes it once.
  useEffect(() => closeCorpus, [closeCorpus]);

  useEffect(() => {
    taskStartedRef.current = false;
    firstTypingRecordedRef.current = false;
    activeZoneRef.current = null;
    zoneStartedAtRef.current = null;
    openHintLevelRef.current = null;
    revisionTrackingRef.current = false;
    revisionCountRef.current = 0;
    lastRevisionTextRef.current = '';
    startTask();
  }, [questionId, startTask]);

  useEffect(() => {
    const node = promptZoneRef.current;
    if (!node || !questionId) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
          if (activeZoneRef.current?.kind !== 'prompt') {
            openZone({ kind: 'prompt' });
          }
        } else if (activeZoneRef.current?.kind === 'prompt') {
          closeActiveZone();
        }
      },
      { threshold: [0, 0.35, 0.6] },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      if (activeZoneRef.current?.kind === 'prompt') {
        closeActiveZone();
      }
    };
  }, [closeActiveZone, openZone, promptZoneRef, questionId]);

  useEffect(() => {
    return () => {
      if (revisionBurstTimerRef.current) window.clearTimeout(revisionBurstTimerRef.current);
      if (taskStartedRef.current && questionId) {
        flushRevisionBurst();
        closeActiveZone();
        enqueueEvent({
          questionId,
          eventType: WRITING_TASK_EVENTS.TASK_END,
          createdAt: nowIso(),
          payload: { reason: 'leave' },
        });
      }
    };
  }, [closeActiveZone, enqueueEvent, flushRevisionBurst, questionId]);

  return {
    recordFirstTyping,
    recordAiRevisionSubmit,
    recordAiScoreSubmit,
    recordRevisionEdit,
    beginRevisionTracking,
    getRevisionCountAfterAi,
    endTask,
    openHint,
    closeHint,
    openRevisionFeedback,
    closeRevisionFeedback,
    openFinalFeedback,
    closeFinalFeedback,
    openCorpus,
    closeCorpus,
    flushTelemetry,
  };
}
