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
Length: each scaffold is 50 to 70 字 in total, aim for about 60. Count each Chinese character as one 字 and each English word as one 字, including the words of any example. Keep English example sentences under 10 words. Use 例如 only once.
Every scaffold must contain one concrete example introduced with 例如 (an idea, an English word or pattern used in a sentence, or the student's own error).
Write each scaffold in Traditional Chinese to the student as 你, with English only for quoted words, examples and sentence patterns. Guide the student; never write the response for them.
- task (content development is weak): ideas, angles and background knowledge the student can use to plan the next task, with one example idea.
- complexity (language complexity is weak): two or three advanced ENGLISH words and one ENGLISH sentence pattern that fit the next task, with 例如 followed by a short English example sentence. Never suggest Chinese words or Chinese connectives.
- accuracy (language accuracy is weak): quote one or two real errors copied exactly from the previous answer after 例如, name what kind of thing to check (for example verb tense, articles, word choice), and ask the student to find the fix. Never give the corrected word or sentence, and never write 應為, 應該是 or 改成. Never invent an error.
- pragmatics (pragmatic appropriateness is weak): tone, politeness, audience awareness and situation details in the next task that the student should adjust for, with an example of a suitable English greeting or phrase. Name the audience and situation exactly as the next task states them; never guess a different reader.
Use the score reasons to make each scaffold specific to this student.
Every idea, example, word and sentence pattern must fit next_task, not previous_task. previous_task and previous_answer only show what this student needs to work on.
Write only the scaffold itself. Never repeat these instructions or add notes about what you are not giving.`;

const CJK = /[\u3400-\u9fff]/;

/** Length the way the teacher counts it: one 字 per Chinese character and per English word. */
export function supportLength(text: string) {
  return (text.match(/[\u3400-\u9fff]/g) ?? []).length + (text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? []).length;
}

/** A scaffold the student sees must be Chinese, give an example, and be about 50 to 70 字. Accuracy must not give the answer. */
export function fitsSupport(text: string, strict = true, key?: string) {
  const length = supportLength(text);
  // Accuracy guides the student to find the fix; any wording that hands over the correction is rejected.
  if (key === 'accuracy' && /應為|應該(是|用|改|為|加)|應改|改成|改為|正確(是|的寫法)|缺少\s*[A-Za-z]/.test(text)) return false;
  return CJK.test(text) && text.includes('例如') && (strict ? length >= 48 && length <= 72 : length >= 42 && length <= 80);
}

/** Asks the writing model for one personalized scaffold per weak criterion. */
export const writeSupport: SupportWriter = async ({ previousTask, answer, nextTask, weak, corrections }) => {
  if (!weak.length) return {};
  const { generate } = eflModel();
  const payload = {
    criteria: weak.map((row) => row.key),
    next_task: nextTask,
    previous_task: previousTask,
    previous_answer: answer,
    scores: weak.map((row) => ({ key: row.key, score: row.score, reason: row.zh || row.en })),
    errors_found: corrections.filter((c) => c.category !== 'optional').map((c) => ({ original: c.original, reason: c.reason })),
  };
  const read = (data: unknown, key: string) => {
    const value = (data as Record<string, unknown> | null)?.[key];
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  };
  const first = await generate(SYSTEM, payload);
  const result: Partial<Record<Criterion, string>> = {};
  for (const row of weak) if (fitsSupport(read(first, row.key), true, row.key)) result[row.key] = read(first, row.key);
  // Up to two more tries for scaffolds that missed the length, the example or the accuracy rule.
  const tries: unknown[] = [first];
  for (let round = 0; round < 2; round++) {
    const retry = weak.filter((row) => !result[row.key]);
    if (!retry.length) break;
    const next = await generate(SYSTEM, { ...payload, criteria: retry.map((row) => row.key), fix: 'Your last answer missed the rules. Each scaffold must be 50 to 70 字 counting English words, include one 例如 with a concrete example, and accuracy must never state the correction.' }).catch(() => null);
    tries.push(next);
    for (const row of retry) if (fitsSupport(read(next, row.key), true, row.key)) result[row.key] = read(next, row.key);
  }
  // Accept a near miss rather than leave a weak criterion without support.
  for (const row of weak) {
    if (result[row.key]) continue;
    const near = tries.map((data) => read(data, row.key)).find((text) => fitsSupport(text, false, row.key));
    if (near) result[row.key] = near;
  }
  return result;
};
