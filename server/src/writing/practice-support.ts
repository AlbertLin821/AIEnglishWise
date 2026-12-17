import type { Advice } from '../adaptive';
import { eflModel } from './efl-model';
import type { ActivityRow, Criterion } from './practice-scaffolds';

export type SupportInput = {
  previousTask: string;
  answer: string;
  nextTask: string;
  weak: ActivityRow[];
  corrections: Advice[];
};
export type SupportWriter = (input: SupportInput) => Promise<Partial<Record<Criterion, string>>>;

const SYSTEM = `You write short scaffolds for a Taiwanese EFL student before their NEXT writing task.
Return JSON only: an object with one string for each requested criterion key, and no other keys.
Each string is Traditional Chinese, about 50 Chinese characters (at most 80), written to the student as 你.
English words, phrases or one short example sentence may appear inside it. Guide the student; never write the response for them.
- task (content development is weak): ideas, angles and background knowledge the student can use to plan the next task.
- complexity (language complexity is weak): two or three advanced ENGLISH words and one ENGLISH sentence pattern that fit the next task. Explain in Traditional Chinese (for example 試著用…、句型：…), but the suggested words and sentence pattern themselves must be English; never suggest Chinese words or Chinese connectives.
- accuracy (language accuracy is weak): quote one or two real errors copied exactly from the previous answer, name what kind of thing to check (for example verb tense, articles, word choice), and ask the student to find the fix. Never give the corrected word or sentence. Never invent an error.
Every scaffold, including complexity, must be written in Traditional Chinese with English only for quoted words, examples and patterns. Write only the scaffold itself. Never repeat these instructions or add notes about what you are not giving.
- pragmatics (pragmatic appropriateness is weak): tone, politeness, audience awareness and situation details in the next task that the student should adjust for. Name the audience and situation exactly as the next task states them; never guess a different reader.
Use the score reasons to make each scaffold specific to this student.
Every idea, example, word and sentence pattern must fit next_task, not previous_task. previous_task and previous_answer only show what this student needs to work on.`;

const CJK = /[㐀-鿿]/;

/** Asks the writing model for one personalized scaffold per weak criterion. */
export const writeSupport: SupportWriter = async ({ previousTask, answer, nextTask, weak, corrections }) => {
  if (!weak.length) return {};
  const { generate } = eflModel();
  const data = (await generate(SYSTEM, {
    criteria: weak.map((row) => row.key),
    next_task: nextTask,
    previous_task: previousTask,
    previous_answer: answer,
    scores: weak.map((row) => ({ key: row.key, score: row.score, reason: row.zh || row.en })),
    errors_found: corrections.filter((c) => c.category !== 'optional').map((c) => ({ original: c.original, reason: c.reason })),
  })) as Record<string, unknown> | null;
  return Object.fromEntries(weak.flatMap((row) => {
    const text = typeof data?.[row.key] === 'string' ? (data[row.key] as string).replace(/\s+/g, ' ').trim() : '';
    // Drop anything that is not a short Chinese scaffold rather than show it to the student.
    return text && CJK.test(text) && text.length <= 220 ? [[row.key, text]] : [];
  }));
};
