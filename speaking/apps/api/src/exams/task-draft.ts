import { z } from 'zod';
import type { TaskType } from '@speakingwise/shared';

export const TASK_DRAFT_PROMPT_VERSION = 'speaking-task-draft-v1';

const line = z.string().trim().min(1).max(2000);
/** What the model must return. Every field is English learner-facing text. */
export const draftOutput = z.object({
  title: z.string().trim().min(1).max(200),
  prompt: z.string().trim().min(1).max(4000),
  text: z.string().trim().max(4000).optional(),
  questions: z.array(line).max(10).optional(),
  sentences: z.array(line).max(10).optional(),
  // Models sometimes send the table as rows with the header first.
  table: z.preprocess(value => Array.isArray(value) && value.every(Array.isArray) ? { columns: value[0], rows: value.slice(1) } : value, z.object({ columns: z.array(z.string().trim().max(200)).min(1).max(6), rows: z.array(z.array(z.string().trim().max(500)).max(6)).min(1).max(12) })).optional(),
  question: z.string().trim().max(2000).optional(),
  followUp: z.string().trim().max(2000).optional(),
  imageAlt: z.string().trim().max(500).optional(),
  modelAnswer: z.array(line).min(1).max(12),
});
export type DraftOutput = z.infer<typeof draftOutput>;

const SHAPES: Record<string, string> = {
  READ_ALOUD: '"text": a 60 to 90 word announcement or short passage to read aloud. "prompt": one line telling the student to read it aloud. "modelAnswer": the passage split into its sentences.',
  DESCRIBE_PICTURE: '"imageAlt": one sentence describing the photo the teacher should find and upload (a common everyday scene). "prompt": ask the student to describe the picture in detail. "modelAnswer": 4 to 6 sentences describing that scene.',
  RESPOND_QUESTIONS: '"questions": exactly 3 related everyday questions on the topic, short first, the last asking for an opinion. "prompt": a one-line context, e.g. a phone survey. "modelAnswer": one or two sentences answering each question, in order.',
  RESPOND_USING_INFORMATION: '"table": {"columns": [...], "rows": [[...], ...]}, a schedule or agenda with 3 or 4 columns and 4 to 6 rows. "questions": exactly 3 questions a caller asks about the table. "prompt": who is calling and why. "modelAnswer": sentences answering the questions from the table, in order.',
  EXPRESS_OPINION: '"question": one opinion question with two sides. "prompt": the same question as the instruction. "modelAnswer": 5 to 7 sentences giving an opinion, two reasons and an example.',
  LISTEN_AND_REPEAT: '"sentences": exactly 7 sentences a guide or staff member would say, getting longer from 5 to 16 words. "prompt": one line naming the setting. "modelAnswer": the same 7 sentences.',
  TAKE_INTERVIEW: '"questions": exactly 4 interview questions on the topic, moving from personal experience to wider opinion. "prompt": who is interviewing the student and why. "modelAnswer": one or two sentences answering each question, in order.',
  IELTS_PART_2: '"question": one three-minute monologue for a named audience. Ask for a position, one objection and a response. "prompt": same as question. "modelAnswer": 6 to 10 sentences of a connected monologue.',
  IELTS_PART_3: '"question": one abstract discussion question. "followUp": one deeper follow-up question. "prompt": the same main question. "modelAnswer": 5 to 7 sentences of a well-developed answer.',
};

const REQUIRED: Record<string, string[]> = {
  READ_ALOUD: ['text'], DESCRIBE_PICTURE: ['imageAlt'], RESPOND_QUESTIONS: ['questions'], RESPOND_USING_INFORMATION: ['table', 'questions'],
  EXPRESS_OPINION: ['question'], LISTEN_AND_REPEAT: ['sentences'], TAKE_INTERVIEW: ['questions'], IELTS_PART_2: ['question'], IELTS_PART_3: ['question', 'followUp'],
};

export function draftSystemPrompt(taskType: TaskType, level: string) {
  return [
    'You write English speaking test questions for teachers in Taiwan.',
    `Write one question of this type: ${taskType}. Pitch vocabulary and grammar at CEFR ${level}.`,
    'Reply with one JSON object only, no markdown. Always include "title" (a short English name for the question), "prompt" and "modelAnswer" (an array of single sentences).',
    SHAPES[taskType] ?? '',
    `Required keys: ${['title', 'prompt', ...(REQUIRED[taskType] ?? []), 'modelAnswer'].map(key => JSON.stringify(key)).join(', ')}. None may be empty.`,
    'All text is in English. Do not include personal data, URLs or HTML.',
  ].join('\n');
}

const unsafe = (value: string) => /<\/?[a-z][^>]*>|https?:\/\//i.test(value);

/** Turns a checked model reply into editor fields for the given task type. */
export function draftToTask(taskType: TaskType, raw: unknown) {
  const draft = draftOutput.parse(raw);
  const texts = [draft.title, draft.prompt, draft.text, draft.question, draft.followUp, draft.imageAlt, ...(draft.questions ?? []), ...(draft.sentences ?? []), ...draft.modelAnswer, ...(draft.table?.columns ?? []), ...(draft.table?.rows.flat() ?? [])];
  if (texts.some(value => value && unsafe(value))) throw new Error('Draft contains markup or links');
  const content: Record<string, unknown> = {};
  const need = <T>(value: T | undefined, name: string): T => { if (value === undefined || (Array.isArray(value) && !value.length)) throw new Error(`Draft is missing ${name}`); return value; };
  switch (taskType) {
    case 'READ_ALOUD': content.text = need(draft.text, 'text'); content.chunks = []; break;
    case 'DESCRIBE_PICTURE': content.imageAlt = draft.imageAlt ?? ''; break;
    case 'RESPOND_QUESTIONS': case 'TAKE_INTERVIEW':
      content.questions = need(draft.questions, 'questions').map((text, i) => ({ no: i + 1, text })); break;
    case 'RESPOND_USING_INFORMATION': {
      const table = need(draft.table, 'table');
      content.material = { type: 'table', columns: table.columns, rows: table.rows };
      content.questions = need(draft.questions, 'questions').map((text, i) => ({ no: i + 1, text })); break;
    }
    case 'LISTEN_AND_REPEAT': {
      const sentences = need(draft.sentences, 'sentences');
      content.sentences = sentences.map((text, i) => ({ index: i + 1, text }));
      content.totalSentences = sentences.length; break;
    }
    case 'IELTS_PART_2': case 'EXPRESS_OPINION': content.question = draft.question ?? draft.prompt; break;
    case 'IELTS_PART_3': content.question = draft.question ?? draft.prompt; content.followUp = need(draft.followUp || undefined, 'followUp'); break;
    default: throw new Error('Unsupported task type');
  }
  return { title: draft.title, prompt: draft.prompt, content, modelAnswer: draft.modelAnswer };
}
