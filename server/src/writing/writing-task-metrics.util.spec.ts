import { computeWritingTaskMetrics } from './writing-task-metrics.util';
import { WRITING_TASK_EVENTS } from './writing-telemetry.events';
import { classifyAiFeedbackTypes, computeWordDiffStats } from './writing-text-diff.util';

describe('writing-text-diff.util', () => {
  it('computes word and sentence changes', () => {
    const diff = computeWordDiffStats(
      'I go school yesterday.',
      'I went to school yesterday and met friends.',
    );
    expect(diff.draftWordCount).toBe(4);
    expect(diff.revisedWordCount).toBe(8);
    expect(diff.wordCountChange).toBe(4);
    expect(diff.addedWordsCount).toBe(4);
    expect(diff.revisionDistance).toBeGreaterThan(0);
  });

  it('classifies feedback types from bilingual text', () => {
    const types = classifyAiFeedbackTypes(
      'Organization is weak. Grammar errors appear in tense. Vocabulary is limited. Tone is too informal for email.',
    );
    expect(types).toEqual(
      expect.arrayContaining(['organization', 'grammar', 'vocabulary', 'tone']),
    );
  });
});

describe('writing-task-metrics.util', () => {
  it('computes research durations and extended research fields', () => {
    const metrics = computeWritingTaskMetrics(
      42,
      [
        { eventType: WRITING_TASK_EVENTS.TASK_START, createdAt: '2026-07-04T00:00:00.000Z' },
        {
          eventType: WRITING_TASK_EVENTS.PROMPT_ZONE_LEAVE,
          createdAt: '2026-07-04T00:00:30.000Z',
          payload: { durationMs: 30000 },
        },
        {
          eventType: WRITING_TASK_EVENTS.HINT_OPEN,
          createdAt: '2026-07-04T00:00:35.000Z',
          payload: { level: 1 },
        },
        {
          eventType: WRITING_TASK_EVENTS.HINT_CLOSE,
          createdAt: '2026-07-04T00:01:05.000Z',
          payload: { level: 1, durationMs: 30000 },
        },
        {
          eventType: WRITING_TASK_EVENTS.HINT_OPEN,
          createdAt: '2026-07-04T00:01:06.000Z',
          payload: { level: 3 },
        },
        {
          eventType: WRITING_TASK_EVENTS.HINT_CLOSE,
          createdAt: '2026-07-04T00:01:16.000Z',
          payload: { level: 3, durationMs: 10000 },
        },
        { eventType: WRITING_TASK_EVENTS.FIRST_TYPING, createdAt: '2026-07-04T00:01:10.000Z' },
        {
          eventType: WRITING_TASK_EVENTS.AI_REVISION_SUBMIT,
          createdAt: '2026-07-04T00:05:10.000Z',
          payload: { wordCount: 4, content: 'I go school yesterday.' },
        },
        {
          eventType: WRITING_TASK_EVENTS.AI_REVISION_FEEDBACK_CLOSE,
          createdAt: '2026-07-04T00:06:10.000Z',
          payload: { durationMs: 45000 },
        },
        {
          eventType: WRITING_TASK_EVENTS.REVISION_BURST,
          createdAt: '2026-07-04T00:07:00.000Z',
          payload: { count: 3 },
        },
        {
          eventType: WRITING_TASK_EVENTS.AI_SCORE_SUBMIT,
          createdAt: '2026-07-04T00:08:10.000Z',
          payload: { wordCount: 8 },
        },
        {
          eventType: WRITING_TASK_EVENTS.FINAL_FEEDBACK_OPEN,
          createdAt: '2026-07-04T00:08:20.000Z',
        },
        {
          eventType: WRITING_TASK_EVENTS.FINAL_FEEDBACK_CLOSE,
          createdAt: '2026-07-04T00:09:00.000Z',
          payload: { durationMs: 20000 },
        },
        {
          eventType: WRITING_TASK_EVENTS.TASK_END,
          createdAt: '2026-07-04T00:09:30.000Z',
          payload: { reason: 'next_question' },
        },
      ],
      {
        aiUsages: [
          {
            featureType: 'ai_revision',
            inputContent: 'I go school yesterday.',
            aiResponse: 'Fix grammar and organization. Vocabulary can be richer.',
            adopted: true,
            studentTextBefore: 'I go school yesterday.',
            createdAt: '2026-07-04T00:05:11.000Z',
          },
          {
            featureType: 'ai_score',
            inputContent: 'I went to school yesterday and met friends.',
            aiResponse: 'Score: 4 / 5',
            studentTextBefore: 'I go school yesterday.',
            studentTextAfter: 'I went to school yesterday and met friends.',
            createdAt: '2026-07-04T00:08:11.000Z',
          },
        ],
        answer: {
          content: 'I went to school yesterday and met friends.',
          wordCount: 8,
          aiScore: 80,
          writingScore: 4,
          cefrLevel: 'B2',
          aiFeedback: 'Score: 4 / 5',
          rubricSubscores: {
            taskCompletion: 4,
            coherenceCohesion: 3.5,
            lexicalResource: 3,
            grammaticalRangeAccuracy: 4,
          },
        },
        session: {
          status: 'submitted',
          answeredQuestionCount: 1,
          totalQuestions: 1,
        },
      },
    );

    expect(metrics.promptViewDurationMs).toBe(30000);
    expect(metrics.hintUsageDurationMs).toBe(40000);
    // From task open (00:00) to first AI revision submit (00:05:10)
    expect(metrics.draftWritingDurationMs).toBe(5 * 60 * 1000 + 10 * 1000);
    // From feedback received (00:05:11) to second score submit (00:08:10)
    expect(metrics.revisionAfterAiDurationMs).toBe(3 * 60 * 1000 - 1000);
    // From task open to second score submit (00:08:10)
    expect(metrics.totalTaskDurationMs).toBe(8 * 60 * 1000 + 10 * 1000);
    expect(metrics.totalTimeOnTaskMs).toBe(8 * 60 * 1000 + 10 * 1000);
    expect(metrics.aiRevisionFeedbackViewDurationMs).toBe(45000);
    expect(metrics.finalFeedbackViewDurationMs).toBe(20000);
    expect(metrics.hint1Clicked).toBe(true);
    expect(metrics.hint3Clicked).toBe(true);
    expect(metrics.hintClickOrder).toEqual([1, 3]);
    expect(metrics.draft1WordCount).toBe(4);
    expect(metrics.draft1Text).toBe('I go school yesterday.');
    expect(metrics.aiRevisionFeedback).toContain('Fix grammar');
    expect(metrics.revisedText).toBe('I went to school yesterday and met friends.');
    expect(metrics.revisionCountAfterAi).toBe(3);
    expect(metrics.wordCountChange).toBe(4);
    expect(metrics.finalFeedbackOpened).toBe(true);
    expect(metrics.taskCompleted).toBe(true);
    expect(metrics.abandonedTask).toBe(false);
    expect(metrics.completionRate).toBe(1);
    expect(metrics.aiFeedbackTypes).toEqual(
      expect.arrayContaining(['grammar', 'organization', 'vocabulary']),
    );
    expect(metrics.rubricSubscores?.taskCompletion).toBe(4);
    expect(metrics.finalAiScore).toBe(80);
    expect(metrics.taskSubmitTime).toBe('2026-07-04T00:08:10.000Z');
  });
});
