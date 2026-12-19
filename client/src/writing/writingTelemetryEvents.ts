/** Standard writing-task telemetry event types (research log). */
export const WRITING_TASK_EVENTS = {
  TASK_START: 'task_start',
  TASK_END: 'task_end',
  PROMPT_ZONE_ENTER: 'prompt_zone_enter',
  PROMPT_ZONE_LEAVE: 'prompt_zone_leave',
  HINT_OPEN: 'hint_open',
  HINT_CLOSE: 'hint_close',
  FIRST_TYPING: 'first_typing',
  AI_REVISION_SUBMIT: 'ai_revision_submit',
  AI_REVISION_FEEDBACK_OPEN: 'ai_revision_feedback_open',
  AI_REVISION_FEEDBACK_CLOSE: 'ai_revision_feedback_close',
  REVISION_BURST: 'revision_burst',
  AI_SCORE_SUBMIT: 'ai_score_submit',
  FINAL_FEEDBACK_OPEN: 'final_feedback_open',
  FINAL_FEEDBACK_CLOSE: 'final_feedback_close',
  CORPUS_OPEN: 'corpus_open',
  CORPUS_CLOSE: 'corpus_close',
  CORPUS_SEARCH: 'corpus_search',
} as const;

export const AI_USAGE_FEATURES = {
  AI_REVISION: 'ai_revision',
  AI_SCORE: 'ai_score',
} as const;

export type WritingTelemetryEventInput = {
  questionId?: number;
  eventType: string;
  payload?: unknown;
  createdAt?: string;
};

export type WritingTelemetrySnapshotInput = {
  questionId: number;
  content: string;
  wordCount?: number;
  writingDurationSeconds?: number;
  snapshotType?: string;
  capturedAt?: string;
};

export type WritingTelemetryAiUsageInput = {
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

export type WritingTelemetryBatch = {
  events: WritingTelemetryEventInput[];
  snapshots: WritingTelemetrySnapshotInput[];
  aiUsages: WritingTelemetryAiUsageInput[];
};
