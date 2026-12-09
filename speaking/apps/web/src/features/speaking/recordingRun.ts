import { api, ApiError } from '../../lib/api';
export type TurnRole = 'STUDENT' | 'EXAMINER' | 'WAITING';
export interface Run {
  id: string; status: string; reason: string | null; attemptId: string; durationMs: number;
  budgetMs: number | null; role: TurnRole; studentMs: number; examinerMs: number; waitingMs: number;
  version: number; serverNow: number; quota: { used: number; reserved: number; remaining: number; limit: number };
  recording: { id: string; status: string; durationMs: number } | null;
}
export interface RunContext { taskId: string; questionIndex: number; mode: 'EXAM' | 'PRACTICE'; sessionId?: string; practiceActivityId?: string; notes?: string }
export interface RunEvent { id: string; kind: 'START' | 'STOP' | 'DEVICE' | 'CANCEL' | 'ROLE' | 'SUSPEND' | 'RESUME'; role?: TurnRole; durationMs?: number; signalPeak?: number; evidence?: 'track-ended' | 'recorder-error' | 'permission-revoked' | 'unknown'; version?: number }
export function runStorageKey(key: string) { return `outwise-recording-run:${key}`; }
export function readRunId(key: string) { try { return localStorage.getItem(runStorageKey(key)); } catch { return null; } }
export function rememberRun(key: string, id: string) { localStorage.setItem(runStorageKey(key), id); }
export function forgetRun(key: string) { try { localStorage.removeItem(runStorageKey(key)); } catch { /* Server ledger remains authoritative. */ } }
export function getRun(id: string) { return api.get<Run>(`/recording-runs/${id}`); }
// Persist event IDs before sending, including when the response is lost or the tab reloads.
export async function sendRunEvent(id: string, event: RunEvent): Promise<Run> {
  const key = `outwise-recording-events:${id}`;
  const pending: RunEvent[] = JSON.parse(localStorage.getItem(key) ?? '[]');
  if (!pending.some((e) => e.id === event.id)) pending.push(event);
  localStorage.setItem(key, JSON.stringify(pending));
  return flushRunEvents(id);
}
const flushes = new Map<string, Promise<Run>>();
export function flushRunEvents(id: string): Promise<Run> {
  const next = (flushes.get(id) ?? Promise.resolve()).catch(() => undefined).then(() => flush(id));
  flushes.set(id, next);
  void next.finally(() => { if (flushes.get(id) === next) flushes.delete(id); }).catch(() => undefined);
  return next;
}
async function flush(id: string): Promise<Run> {
  const key = `outwise-recording-events:${id}`;
  let result: Run | undefined;
  for (;;) {
    const pending: RunEvent[] = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!pending.length) break;
    const next = pending[0]!;
    try { result = await api.post<Run>(`/recording-runs/${id}/events`, next); }
    catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        const remaining: RunEvent[] = JSON.parse(localStorage.getItem(key) ?? '[]');
        localStorage.setItem(key, JSON.stringify(remaining.filter(event => event.id !== next.id)));
      }
      throw error;
    }
    const current: RunEvent[] = JSON.parse(localStorage.getItem(key) ?? '[]');
    localStorage.setItem(key, JSON.stringify(current.filter((e) => e.id !== next.id)));
  }
  return result ?? getRun(id);
}
