import { describe, it, expect } from 'vitest';
import {
  earnedPointsOnQuestion,
  formatSessionTotalScore,
  hasCompleteScores,
  questionWeightPercent,
  sessionEarnedPoints,
  sessionMaxPoints,
  sessionScorePercent,
} from './sessionScore';

const sampleAnswers = [
  { aiScore: 25, question: { maxPoints: 20 } },
  { aiScore: 75, question: { maxPoints: 20 } },
  { aiScore: 50, question: { maxPoints: 20 } },
  { aiScore: 50, question: { maxPoints: 20 } },
  { aiScore: 75, question: { maxPoints: 20 } },
  { aiScore: 30, question: { maxPoints: 100 } },
];

describe('sessionScorePercent', () => {
  it('returns 0 for empty answers', () => {
    expect(sessionScorePercent([])).toBe(0);
    expect(sessionScorePercent(null)).toBe(0);
  });

  it('matches simple average when all maxPoints equal 100', () => {
    const answers = [
      { aiScore: 80, question: { maxPoints: 100 } },
      { aiScore: 60, question: { maxPoints: 100 } },
    ];
    expect(sessionScorePercent(answers)).toBe(70);
  });

  it('weights by maxPoints', () => {
    const answers = [
      { aiScore: 100, question: { maxPoints: 10 } },
      { aiScore: 0, question: { maxPoints: 90 } },
    ];
    expect(sessionScorePercent(answers)).toBe(10);
  });

  it('uses exam maxPoints total (Pre-test 200)', () => {
    // 5+15+10+10+15+30 = 85 / 200 → 42.5 → 43%
    expect(sessionEarnedPoints(sampleAnswers)).toBe(85);
    expect(sessionMaxPoints(sampleAnswers)).toBe(200);
    expect(sessionScorePercent(sampleAnswers)).toBe(43);
    expect(formatSessionTotalScore(sampleAnswers)).toBe('85 / 200');
  });
});

describe('hasCompleteScores', () => {
  it('withholds scores until EFL review or retesting is complete', () => {
    expect(hasCompleteScores([{ aiScore: 0, aiModel: 'efl-v2:review' }])).toBe(false);
    expect(hasCompleteScores([{ aiScore: 0, aiModel: 'efl-v2:retest' }])).toBe(false);
    expect(hasCompleteScores([{ aiScore: 0, aiModel: 'efl-v2:teacher' }])).toBe(true);
  });
  it('requires every answer to have a non-null score', () => {
    expect(hasCompleteScores([{ aiScore: 80 }, { aiScore: 0 }])).toBe(true);
    expect(hasCompleteScores([{ aiScore: 80 }, { aiScore: null }])).toBe(false);
    expect(hasCompleteScores([])).toBe(false);
  });
});

describe('earnedPointsOnQuestion', () => {
  it('scales ai percentage to max points', () => {
    expect(earnedPointsOnQuestion(50, 20)).toBe(10);
    expect(earnedPointsOnQuestion(75, 20)).toBe(15);
  });
});

describe('questionWeightPercent', () => {
  it('shows share of exam weight', () => {
    expect(questionWeightPercent(20, 200)).toBe(10);
    expect(questionWeightPercent(100, 200)).toBe(50);
  });
});
