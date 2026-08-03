import { useCallback, useEffect, useRef } from 'react';
import { examsApi } from '../api';
import type { WritingTelemetryBatch } from '../writing/writingTelemetryEvents';

const EMPTY_BATCH: WritingTelemetryBatch = { events: [], snapshots: [], aiUsages: [] };

export function useTelemetryQueue(sessionId: number | undefined) {
  const queueRef = useRef<WritingTelemetryBatch>({ ...EMPTY_BATCH, events: [], snapshots: [], aiUsages: [] });
  const flushInFlightRef = useRef(false);

  const enqueueEvent = useCallback((event: WritingTelemetryBatch['events'][number]) => {
    queueRef.current = {
      ...queueRef.current,
      events: [...queueRef.current.events, event].slice(-400),
    };
  }, []);

  const enqueueSnapshot = useCallback((snapshot: WritingTelemetryBatch['snapshots'][number]) => {
    queueRef.current = {
      ...queueRef.current,
      snapshots: [...queueRef.current.snapshots, snapshot].slice(-160),
    };
  }, []);

  const enqueueAiUsage = useCallback((usage: WritingTelemetryBatch['aiUsages'][number]) => {
    queueRef.current = {
      ...queueRef.current,
      aiUsages: [...queueRef.current.aiUsages, usage].slice(-120),
    };
  }, []);

  const flushTelemetry = useCallback(async (options?: { keepalive?: boolean }) => {
    if (!sessionId || flushInFlightRef.current) return false;
    const pending: WritingTelemetryBatch = {
      events: [...queueRef.current.events],
      snapshots: [...queueRef.current.snapshots],
      aiUsages: [...queueRef.current.aiUsages],
    };
    if (pending.events.length === 0 && pending.snapshots.length === 0 && pending.aiUsages.length === 0) {
      return true;
    }
    queueRef.current = { events: [], snapshots: [], aiUsages: [] };
    flushInFlightRef.current = true;
    try {
      await examsApi.submitTelemetry(sessionId, pending, options);
      return true;
    } catch {
      queueRef.current = {
        events: [...pending.events, ...queueRef.current.events].slice(-400),
        snapshots: [...pending.snapshots, ...queueRef.current.snapshots].slice(-160),
        aiUsages: [...pending.aiUsages, ...queueRef.current.aiUsages].slice(-120),
      };
      return false;
    } finally {
      flushInFlightRef.current = false;
    }
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return undefined;
    const interval = window.setInterval(() => {
      void flushTelemetry();
    }, 12_000);
    const onHide = () => {
      void flushTelemetry({ keepalive: true });
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void flushTelemetry({ keepalive: true });
    });
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', onHide);
      void flushTelemetry({ keepalive: true });
    };
  }, [flushTelemetry, sessionId]);

  return {
    enqueueEvent,
    enqueueSnapshot,
    enqueueAiUsage,
    flushTelemetry,
  };
}
