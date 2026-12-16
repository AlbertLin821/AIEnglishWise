import { api } from './api';

export interface Attempt {
  id: string;
  status: string;
  startedAt: string;
}

export interface ScoreFeedback {
  kind: string;
  title: string;
  body: string;
}

export interface RecordingStatus {
  id: string;
  status: 'UPLOADING' | 'UPLOADED' | 'TRANSCRIBING' | 'TRANSCRIBED' | 'FAILED';
  durationMs: number;
  error: string | null;
  createdAt: string;
  scoreRequested?: boolean;
  canRequestScore?: boolean;
  practiceActivityId?: string | null;
  transcript: {
    text: string;
    language: string;
    segments: Array<{ start: number; end: number; text: string; confidence: number | null }>;
    provider: string;
  } | null;
  score: {
    overall: number | null;
    dimensions: Record<string, number>;
    details: unknown;
    sampleAnswer: string | null;
    model: string;
    promptVersion: string;
    provider?: string;
    feedback: ScoreFeedback[];
  } | null;
}

export function createAttempt(taskId: string, mode: 'EXAM' | 'PRACTICE' = 'PRACTICE', questionIndex = 0, sessionId?: string, notes?: string) {
  return api.post<Attempt>('/attempts', { taskId, mode, questionIndex, sessionId, notes });
}

/** 上傳錄音，走 multipart。 */
export async function uploadRecording(
  attemptId: string,
  blob: Blob,
  durationMs: number,
  runId: string,
  filename = 'answer.webm',
): Promise<RecordingStatus> {
  const form = new FormData();
  form.append('file', blob, filename);
  form.append('durationMs', String(durationMs));
  form.append('runId', runId);

  return api.form<RecordingStatus>(`/recordings/attempts/${attemptId}`, form);
}

export function getRecording(recordingId: string) {
  return api.get<RecordingStatus>(`/recordings/${recordingId}`);
}
