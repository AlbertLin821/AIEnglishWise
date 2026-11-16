import { WRITING_TASK_EVENTS } from './writing-telemetry.events';
import {
  classifyAiFeedbackTypes,
  computeWordDiffStats,
  normalizeRubricSubscores,
  type AiFeedbackType,
  type RubricSubscores,
} from './writing-text-diff.util';

export type WritingEventRow = {
  eventType: string;
  createdAt: string | Date;
  payload?: unknown;
};

export type WritingAiUsageRow = {
  featureType: string;
  inputContent?: string | null;
  aiResponse?: string | null;
  adopted?: boolean | null;
  studentTextBefore?: string | null;
  studentTextAfter?: string | null;
  adoptedChanges?: unknown;
  createdAt: string | Date;
};

export type WritingAnswerRow = {
  content?: string | null;
  wordCount?: number | null;
  aiScore?: number | null;
  aiFeedback?: string | null;
  writingScore?: number | null;
  cefrLevel?: string | null;
  rubricSubscores?: unknown;
};

export type WritingSessionContext = {
  status?: string | null;
  submittedAt?: string | Date | null;
  answeredQuestionCount?: number | null;
  totalQuestions?: number | null;
};

export type WritingTaskMetrics = {
  questionId: number;
  taskStartTime: string | null;
  taskEndTime: string | null;
  taskSubmitTime: string | null;
  totalTimeOnTaskMs: number | null;
  promptViewDurationMs: number;
  hintUsageDurationMs: number;
  hint1Clicked: boolean;
  hint2Clicked: boolean;
  hint3Clicked: boolean;
  hint1ClickTime: string | null;
  hint1ViewDurationMs: number;
  hint2ClickTime: string | null;
  hint2ViewDurationMs: number;
  hint3ClickTime: string | null;
  hint3ViewDurationMs: number;
  hintClickOrder: number[];
  firstTypingTime: string | null;
  draft1WordCount: number | null;
  draft1Text: string | null;
  /** First AI revision feedback text (practice only). */
  aiRevisionFeedback: string | null;
  aiFeedbackRequestTime: string | null;
  aiFeedbackTypes: AiFeedbackType[];
  aiRevisionFeedbackViewDurationMs: number;
  revisionCountAfterAi: number;
  revisionAfterAiDurationMs: number | null;
  /** Student text after revision, submitted for second scoring. */
  revisedText: string | null;
  revisedWordCount: number | null;
  changedWordsCount: number | null;
  addedWordsCount: number | null;
  deletedWordsCount: number | null;
  draftRevisionDistance: number | null;
  wordCountChange: number | null;
  sentenceCountChange: number | null;
  aiFeedbackAdopted: boolean | null;
  finalAiScore: number | null;
  finalWritingScore: number | null;
  finalCefrLevel: string | null;
  finalAiFeedback: string | null;
  rubricSubscores: RubricSubscores | null;
  aiScoreSubmitTime: string | null;
  finalFeedbackOpened: boolean;
  finalFeedbackViewDurationMs: number;
  draftWritingDurationMs: number | null;
  totalTaskDurationMs: number | null;
  taskCompleted: boolean;
  abandonedTask: boolean;
  completionRate: number | null;
  /** @deprecated alias kept for UI compatibility */
  aiRevisionSubmitTime: string | null;
};

function toTime(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

function toIso(value: string | Date | null | undefined): string | null {
  const time = toTime(value);
  return time == null ? null : new Date(time).toISOString();
}

function payloadNumber(payload: unknown, key: string): number {
  if (!payload || typeof payload !== 'object') return 0;
  const raw = (payload as Record<string, unknown>)[key];
  const num = Number(raw);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
}

function payloadValue(payload: unknown, key: string): unknown {
  if (!payload || typeof payload !== 'object') return undefined;
  return (payload as Record<string, unknown>)[key];
}

function firstEventTime(events: WritingEventRow[], type: string): string | null {
  const row = events.find((event) => event.eventType === type);
  return row ? toIso(row.createdAt) : null;
}

function lastEventTime(events: WritingEventRow[], type: string): string | null {
  const rows = events.filter((event) => event.eventType === type);
  const row = rows[rows.length - 1];
  return row ? toIso(row.createdAt) : null;
}

function sumEventDuration(events: WritingEventRow[], type: string, key = 'durationMs'): number {
  return events
    .filter((event) => event.eventType === type)
    .reduce((sum, event) => sum + payloadNumber(event.payload, key), 0);
}

function hintMetrics(events: WritingEventRow[], level: number) {
  const open = events.find(
    (event) =>
      event.eventType === WRITING_TASK_EVENTS.HINT_OPEN &&
      payloadNumber(event.payload, 'level') === level,
  );
  const durationMs = events
    .filter(
      (event) =>
        event.eventType === WRITING_TASK_EVENTS.HINT_CLOSE &&
        payloadNumber(event.payload, 'level') === level,
    )
    .reduce((sum, event) => sum + payloadNumber(event.payload, 'durationMs'), 0);
  return {
    clicked: Boolean(open),
    clickTime: open ? toIso(open.createdAt) : null,
    durationMs,
  };
}

function extractHintClickOrder(events: WritingEventRow[]): number[] {
  const order: number[] = [];
  for (const event of events) {
    if (event.eventType !== WRITING_TASK_EVENTS.HINT_OPEN) continue;
    const level = payloadNumber(event.payload, 'level');
    if (Number.isSafeInteger(level) && level >= 1) order.push(level);
  }
  return order;
}

function firstAiUsage(
  usages: WritingAiUsageRow[],
  featureType: string,
): WritingAiUsageRow | null {
  return usages.find((usage) => usage.featureType === featureType) ?? null;
}

function lastAiUsage(
  usages: WritingAiUsageRow[],
  featureType: string,
): WritingAiUsageRow | null {
  const rows = usages.filter((usage) => usage.featureType === featureType);
  return rows[rows.length - 1] ?? null;
}

export function computeWritingTaskMetrics(
  questionId: number,
  events: WritingEventRow[],
  options?: {
    aiUsages?: WritingAiUsageRow[];
    answer?: WritingAnswerRow | null;
    session?: WritingSessionContext | null;
  },
): WritingTaskMetrics {
  const sorted = [...events].sort(
    (a, b) => (toTime(a.createdAt) ?? 0) - (toTime(b.createdAt) ?? 0),
  );
  const aiUsages = [...(options?.aiUsages ?? [])].sort(
    (a, b) => (toTime(a.createdAt) ?? 0) - (toTime(b.createdAt) ?? 0),
  );
  const answer = options?.answer ?? null;
  const session = options?.session ?? null;

  const taskStartTime = firstEventTime(sorted, WRITING_TASK_EVENTS.TASK_START);
  const taskEndTime = lastEventTime(sorted, WRITING_TASK_EVENTS.TASK_END);
  const firstTypingTime = firstEventTime(sorted, WRITING_TASK_EVENTS.FIRST_TYPING);
  const aiRevisionSubmitTime = firstEventTime(sorted, WRITING_TASK_EVENTS.AI_REVISION_SUBMIT);
  const aiScoreSubmitTime = firstEventTime(sorted, WRITING_TASK_EVENTS.AI_SCORE_SUBMIT);
  const taskSubmitTime = aiScoreSubmitTime;

  const hint1 = hintMetrics(sorted, 1);
  const hint2 = hintMetrics(sorted, 2);
  const hint3 = hintMetrics(sorted, 3);
  const hintClickOrder = extractHintClickOrder(sorted);

  const promptViewDurationMs = sumEventDuration(sorted, WRITING_TASK_EVENTS.PROMPT_ZONE_LEAVE);
  const hintUsageDurationMs = sumEventDuration(sorted, WRITING_TASK_EVENTS.HINT_CLOSE);
  const aiRevisionFeedbackViewDurationMs = sumEventDuration(
    sorted,
    WRITING_TASK_EVENTS.AI_REVISION_FEEDBACK_CLOSE,
  );
  const finalFeedbackViewDurationMs = sumEventDuration(
    sorted,
    WRITING_TASK_EVENTS.FINAL_FEEDBACK_CLOSE,
  );
  const finalFeedbackOpened = sorted.some(
    (event) => event.eventType === WRITING_TASK_EVENTS.FINAL_FEEDBACK_OPEN,
  );

  const revisionSubmitEvent = sorted.find(
    (event) => event.eventType === WRITING_TASK_EVENTS.AI_REVISION_SUBMIT,
  );
  const scoreSubmitEvent = sorted.find(
    (event) => event.eventType === WRITING_TASK_EVENTS.AI_SCORE_SUBMIT,
  );
  const revisionUsage = firstAiUsage(aiUsages, 'ai_revision');
  const scoreUsage = lastAiUsage(aiUsages, 'ai_score');

  const draftStart = toTime(taskStartTime);
  const draftEnd = toTime(aiRevisionSubmitTime);
  const draftWritingDurationMs =
    draftStart != null && draftEnd != null && draftEnd >= draftStart
      ? draftEnd - draftStart
      : null;

  // Time from receiving first-revision feedback to submitting second score.
  const feedbackReceivedAt =
    toTime(revisionUsage?.createdAt) ??
    toTime(
      sorted.find((event) => event.eventType === WRITING_TASK_EVENTS.AI_REVISION_FEEDBACK_OPEN)
        ?.createdAt,
    ) ??
    toTime(aiRevisionSubmitTime);
  const revisionEnd = toTime(aiScoreSubmitTime);
  const revisionAfterAiDurationMs =
    feedbackReceivedAt != null && revisionEnd != null && revisionEnd >= feedbackReceivedAt
      ? revisionEnd - feedbackReceivedAt
      : null;

  const totalStart = toTime(taskStartTime);
  // Prefer second-score submit as the end of "two grading rounds".
  const totalEnd =
    toTime(aiScoreSubmitTime) ?? toTime(taskEndTime) ?? toTime(session?.submittedAt);
  const totalTaskDurationMs =
    totalStart != null && totalEnd != null && totalEnd >= totalStart
      ? totalEnd - totalStart
      : null;

  const draft1Text =
    revisionUsage?.inputContent ??
    revisionUsage?.studentTextBefore ??
    (typeof payloadValue(revisionSubmitEvent?.payload, 'content') === 'string'
      ? String(payloadValue(revisionSubmitEvent?.payload, 'content'))
      : null);
  const draft1WordCountRaw =
    payloadNumber(revisionSubmitEvent?.payload, 'wordCount') ||
    (draft1Text ? computeWordDiffStats('', draft1Text).revisedWordCount : 0);
  const draft1WordCount =
    revisionSubmitEvent || revisionUsage ? draft1WordCountRaw : null;

  const revisedText =
    scoreUsage?.inputContent ??
    scoreUsage?.studentTextAfter ??
    scoreUsage?.studentTextBefore ??
    answer?.content ??
    null;
  const revisedWordCountRaw =
    payloadNumber(scoreSubmitEvent?.payload, 'wordCount') ||
    (typeof answer?.wordCount === 'number' ? answer.wordCount : null) ||
    (revisedText ? computeWordDiffStats('', revisedText).revisedWordCount : null);
  const revisedWordCount =
    scoreSubmitEvent || scoreUsage || answer?.content != null ? revisedWordCountRaw : null;

  const aiRevisionFeedback = revisionUsage?.aiResponse
    ? String(revisionUsage.aiResponse)
    : null;

  const revisionBurstEvents = sorted.filter(
    (event) => event.eventType === WRITING_TASK_EVENTS.REVISION_BURST,
  );
  const revisionCountFromEvents = revisionBurstEvents.reduce(
    (sum, event) => sum + Math.max(1, payloadNumber(event.payload, 'count') || 1),
    0,
  );
  const revisionCountFromPayload = payloadNumber(scoreSubmitEvent?.payload, 'revisionCountAfterAi');
  const revisionCountAfterAi =
    revisionCountFromEvents > 0
      ? revisionCountFromEvents
      : revisionCountFromPayload > 0
        ? revisionCountFromPayload
        : draft1Text && revisedText && draft1Text.trim() !== revisedText.trim()
          ? 1
          : 0;

  const payloadDiff = scoreSubmitEvent?.payload as Record<string, unknown> | undefined;
  const usageDiff =
    scoreUsage?.adoptedChanges && typeof scoreUsage.adoptedChanges === 'object'
      ? (scoreUsage.adoptedChanges as Record<string, unknown>)
      : null;
  const computedDiff =
    draft1Text != null && revisedText != null
      ? computeWordDiffStats(draft1Text, revisedText)
      : null;

  const pickDiffNumber = (key: keyof NonNullable<typeof computedDiff>): number | null => {
    const fromPayload = payloadDiff?.[key];
    if (typeof fromPayload === 'number' && Number.isFinite(fromPayload)) return Math.round(fromPayload);
    const fromUsage = usageDiff?.[key];
    if (typeof fromUsage === 'number' && Number.isFinite(fromUsage)) return Math.round(fromUsage);
    if (computedDiff) return computedDiff[key];
    return null;
  };

  const aiFeedbackTypesFromPayload = Array.isArray(payloadValue(revisionSubmitEvent?.payload, 'aiFeedbackTypes'))
    ? (payloadValue(revisionSubmitEvent?.payload, 'aiFeedbackTypes') as unknown[])
        .map((item) => String(item))
        .filter(Boolean)
    : [];
  const usageFeedbackTypes =
    revisionUsage?.adoptedChanges &&
    typeof revisionUsage.adoptedChanges === 'object' &&
    Array.isArray((revisionUsage.adoptedChanges as Record<string, unknown>).aiFeedbackTypes)
      ? ((revisionUsage.adoptedChanges as Record<string, unknown>).aiFeedbackTypes as unknown[])
          .map((item) => String(item))
          .filter(Boolean)
      : [];
  const aiFeedbackTypes = (
    aiFeedbackTypesFromPayload.length
      ? aiFeedbackTypesFromPayload
      : usageFeedbackTypes.length
        ? usageFeedbackTypes
        : classifyAiFeedbackTypes(revisionUsage?.aiResponse)
  ) as AiFeedbackType[];

  const rubricSubscores =
    normalizeRubricSubscores(answer?.rubricSubscores) ??
    normalizeRubricSubscores(payloadValue(scoreSubmitEvent?.payload, 'rubricSubscores')) ??
    normalizeRubricSubscores(
      scoreUsage?.adoptedChanges && typeof scoreUsage.adoptedChanges === 'object'
        ? (scoreUsage.adoptedChanges as Record<string, unknown>).rubricSubscores
        : null,
    );

  const status = String(session?.status ?? '');
  const hasScoreSubmit = Boolean(aiScoreSubmitTime || scoreUsage);
  const taskCompleted =
    hasScoreSubmit || status === 'submitted' || status === 'graded';
  const leftWithoutFinish = sorted.some(
    (event) =>
      event.eventType === WRITING_TASK_EVENTS.TASK_END &&
      String(payloadValue(event.payload, 'reason') ?? '') === 'leave',
  );
  const abandonedTask = !taskCompleted && (leftWithoutFinish || status === 'paused');

  const totalQuestions = Number(session?.totalQuestions);
  const answeredQuestionCount = Number(session?.answeredQuestionCount);
  const completionRate =
    Number.isFinite(totalQuestions) && totalQuestions > 0 && Number.isFinite(answeredQuestionCount)
      ? Math.min(1, Math.max(0, answeredQuestionCount / totalQuestions))
      : taskCompleted
        ? 1
        : taskStartTime
          ? 0
          : null;

  const aiFeedbackAdopted =
    typeof revisionUsage?.adopted === 'boolean' ? revisionUsage.adopted : null;

  return {
    questionId,
    taskStartTime,
    taskEndTime,
    taskSubmitTime,
    totalTimeOnTaskMs: totalTaskDurationMs,
    promptViewDurationMs,
    hintUsageDurationMs,
    hint1Clicked: hint1.clicked,
    hint2Clicked: hint2.clicked,
    hint3Clicked: hint3.clicked,
    hint1ClickTime: hint1.clickTime,
    hint1ViewDurationMs: hint1.durationMs,
    hint2ClickTime: hint2.clickTime,
    hint2ViewDurationMs: hint2.durationMs,
    hint3ClickTime: hint3.clickTime,
    hint3ViewDurationMs: hint3.durationMs,
    hintClickOrder,
    firstTypingTime,
    draft1WordCount,
    draft1Text,
    aiRevisionFeedback,
    aiFeedbackRequestTime: aiRevisionSubmitTime,
    aiFeedbackTypes,
    aiRevisionFeedbackViewDurationMs,
    revisionCountAfterAi,
    revisionAfterAiDurationMs,
    revisedText,
    revisedWordCount,
    changedWordsCount: pickDiffNumber('changedWordsCount'),
    addedWordsCount: pickDiffNumber('addedWordsCount'),
    deletedWordsCount: pickDiffNumber('deletedWordsCount'),
    draftRevisionDistance: pickDiffNumber('revisionDistance'),
    wordCountChange: pickDiffNumber('wordCountChange'),
    sentenceCountChange: pickDiffNumber('sentenceCountChange'),
    aiFeedbackAdopted,
    finalAiScore:
      answer?.aiScore != null && Number.isFinite(Number(answer.aiScore))
        ? Number(answer.aiScore)
        : null,
    finalWritingScore:
      answer?.writingScore != null && Number.isFinite(Number(answer.writingScore))
        ? Number(answer.writingScore)
        : null,
    finalCefrLevel: answer?.cefrLevel ?? null,
    finalAiFeedback: answer?.aiFeedback ?? scoreUsage?.aiResponse ?? null,
    rubricSubscores,
    aiScoreSubmitTime,
    finalFeedbackOpened,
    finalFeedbackViewDurationMs,
    draftWritingDurationMs,
    totalTaskDurationMs,
    taskCompleted,
    abandonedTask,
    completionRate,
    aiRevisionSubmitTime,
  };
}

export function metricsToCsvRow(
  metrics: WritingTaskMetrics,
  extras: { sessionId: number; studentId?: string; studentName?: string; orderNum?: number },
): string {
  const rubric = metrics.rubricSubscores;
  const cells = [
    extras.sessionId,
    metrics.questionId,
    extras.orderNum ?? '',
    extras.studentId ?? '',
    extras.studentName ?? '',
    metrics.taskStartTime ?? '',
    metrics.taskEndTime ?? '',
    metrics.taskSubmitTime ?? '',
    metrics.totalTimeOnTaskMs ?? '',
    metrics.promptViewDurationMs,
    metrics.hintUsageDurationMs,
    metrics.hint1Clicked ? 1 : 0,
    metrics.hint2Clicked ? 1 : 0,
    metrics.hint3Clicked ? 1 : 0,
    metrics.hintClickOrder.join('>'),
    metrics.hint1ClickTime ?? '',
    metrics.hint1ViewDurationMs,
    metrics.hint2ClickTime ?? '',
    metrics.hint2ViewDurationMs,
    metrics.hint3ClickTime ?? '',
    metrics.hint3ViewDurationMs,
    metrics.firstTypingTime ?? '',
    metrics.draft1WordCount ?? '',
    metrics.draft1Text ?? '',
    metrics.aiRevisionFeedback ?? '',
    metrics.aiFeedbackRequestTime ?? '',
    metrics.aiFeedbackTypes.join('|'),
    metrics.aiRevisionFeedbackViewDurationMs,
    metrics.revisionCountAfterAi,
    metrics.revisionAfterAiDurationMs ?? '',
    metrics.revisedText ?? '',
    metrics.revisedWordCount ?? '',
    metrics.changedWordsCount ?? '',
    metrics.addedWordsCount ?? '',
    metrics.deletedWordsCount ?? '',
    metrics.draftRevisionDistance ?? '',
    metrics.wordCountChange ?? '',
    metrics.sentenceCountChange ?? '',
    metrics.aiFeedbackAdopted == null ? '' : metrics.aiFeedbackAdopted ? 1 : 0,
    metrics.finalAiScore ?? '',
    metrics.finalWritingScore ?? '',
    metrics.finalCefrLevel ?? '',
    rubric?.taskCompletion ?? '',
    rubric?.coherenceCohesion ?? '',
    rubric?.lexicalResource ?? '',
    rubric?.grammaticalRangeAccuracy ?? '',
    metrics.aiScoreSubmitTime ?? '',
    metrics.finalFeedbackOpened ? 1 : 0,
    metrics.finalFeedbackViewDurationMs,
    metrics.draftWritingDurationMs ?? '',
    metrics.totalTaskDurationMs ?? '',
    metrics.taskCompleted ? 1 : 0,
    metrics.abandonedTask ? 1 : 0,
    metrics.completionRate == null ? '' : Math.round(metrics.completionRate * 1000) / 1000,
  ];
  return cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',');
}

export const WRITING_METRICS_CSV_HEADER =
  'sessionId,questionId,orderNum,studentId,studentName,taskStartTime,taskEndTime,taskSubmitTime,totalTimeOnTaskMs,promptViewDurationMs,hintUsageDurationMs,hint1Clicked,hint2Clicked,hint3Clicked,hintClickOrder,hint1ClickTime,hint1ViewDurationMs,hint2ClickTime,hint2ViewDurationMs,hint3ClickTime,hint3ViewDurationMs,firstTypingTime,draft1WordCount,draft1Text,aiRevisionFeedback,aiFeedbackRequestTime,aiFeedbackTypes,aiRevisionFeedbackViewDurationMs,revisionCountAfterAi,revisionAfterAiDurationMs,revisedText,revisedWordCount,changedWordsCount,addedWordsCount,deletedWordsCount,draftRevisionDistance,wordCountChange,sentenceCountChange,aiFeedbackAdopted,finalAiScore,finalWritingScore,finalCefrLevel,rubricTaskCompletion,rubricCoherenceCohesion,rubricLexicalResource,rubricGrammaticalRangeAccuracy,aiScoreSubmitTime,finalFeedbackOpened,finalFeedbackViewDurationMs,draftWritingDurationMs,totalTaskDurationMs,taskCompleted,abandonedTask,completionRate';
