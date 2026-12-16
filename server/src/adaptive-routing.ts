import type { Entry, Stage, Step } from './adaptive';
import { scaffolds, writingScaffolds, type Scaffold } from './adaptive-diagnosis';

export const difficulties = ['guided', 'standard', 'challenge'] as const;
export type Difficulty = (typeof difficulties)[number];

function initialHints(score: number | null, cefrHints: number) {
  if (score == null) return cefrHints;
  if (score < 40) return 3;
  if (score < 60) return Math.min(3, Math.max(2, cefrHints + 1));
  if (score >= 90) return Math.max(0, cefrHints - 1);
  return cefrHints;
}

export function nextSupport(previous: Entry, cefrHints: number) {
  const { overall, difficulty, available } = previous;
  if (!difficulty) {
    const hints = initialHints(overall, cefrHints);
    const initial: Difficulty = hints >= 2 ? 'guided' : hints === 1 ? 'standard' : 'challenge';
    return { available: hints, difficulty: initial };
  }
  if (overall == null) return { difficulty, available };
  const change = overall >= 80 ? 1 : overall < 60 ? -1 : 0;
  const tier = Math.max(0, Math.min(2, difficulties.indexOf(difficulty) + change));
  return {
    difficulty: difficulties[tier],
    available: Math.max(0, Math.min(3, available - change)),
  };
}

const tasks: Record<Scaffold, Record<Difficulty, string>> = {
  taskCompletion: {
    guided: 'State your purpose and answer the main request directly.',
    standard: 'Address each request and include a specific detail that matters to your reader.',
    challenge: 'Address every requirement in a suitable tone and anticipate a question your reader may have.',
  },
  coherenceCohesion: {
    guided: 'Put your main idea first. Link it to a supporting detail with a connecting word.',
    standard: 'Group related details and show how each idea leads to the next.',
    challenge:
      'Build a clear progression of ideas. Vary the transitions and connect the ending to the opening.',
  },
  lexicalResource: {
    guided: 'Choose a specific noun and a verb that describe the situation.',
    standard: 'Use precise topic vocabulary and rephrase repeated words where it sounds natural.',
    challenge: 'Use natural word combinations and precise language to express a subtle distinction.',
  },
  grammaticalRangeAccuracy: {
    guided: 'Write complete sentences. Check the subject and verb in each one.',
    standard:
      'Combine two related ideas in a complex sentence and check that your verb tenses fit the timeline.',
    challenge:
      'Vary sentence patterns and use subordinate clauses to show the relationships between ideas accurately.',
  },
  understanding: {
    guided: 'Start with a direct answer to the main request. Use simple words that fit the intended reader.',
    standard:
      'Write for the intended reader. Address each part of the request and make the purpose clear in your opening.',
    challenge:
      'Address all requirements in a suitable register. Anticipate a question the reader might ask and answer it within your response.',
  },
  content: {
    guided: 'State your main idea and give one specific detail that helps the reader understand it.',
    standard: 'Develop your main idea with a relevant example. Explain how the example supports your point.',
    challenge:
      'Develop your main idea with two distinct, relevant details. Explain their connection and why it matters to the reader.',
  },
  organization: {
    guided:
      'Write a connected response. Put the main idea first and link the next detail to it with a connecting word.',
    standard:
      'Group related ideas together. Use transitions to move from your opening to the supporting details and a clear ending.',
    challenge:
      'Structure the response around a progression of ideas. Vary the transitions and close by connecting the final point to the opening.',
  },
};

export function assignedQuestion(step: Step, state: Stage) {
  const { focus, difficulty, hintKinds, available } = state;
  const match = step.variants?.find((q) => q.focus === focus && q.difficulty === difficulty);
  const question = match ?? step;
  const prompt =
    focus && difficulty && !match ? question.prompt + '\n\n' + tasks[focus][difficulty] : question.prompt;
  // Older plans contain numbered hints with no category. Preserve their authored order.
  const order: readonly Scaffold[] =
    question.hints.length === writingScaffolds.length ? writingScaffolds : scaffolds;
  const hints = hintKinds
    ? hintKinds.map((kind) => question.hints[order.indexOf(kind)])
    : question.hints.slice(0, available);
  return { prompt, hints, matchedVariant: Boolean(match) };
}
