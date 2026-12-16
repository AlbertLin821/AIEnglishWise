import { BadRequestException } from '@nestjs/common';
import { writingScaffolds, type WritingScaffold } from './adaptive-diagnosis';
import { difficulties, type Difficulty } from './adaptive-routing';
import {
  parseDraftFields,
  PracticeDraftGenerator,
  type DraftSource,
} from './questions/practice-question-draft';

// Adaptive plans store a single prompt. All genre-specific information must fit in that text.
const genres = {
  general_paragraph_writing:
    'Ask for a single paragraph for a specific reader and purpose with supporting details.',
  essay_writing:
    'Give a clear issue and ask for an essay with a position, reasons, examples and a conclusion.',
  paragraph_writing:
    'Ask for a paragraph comparing data. Include the categories, units and numeric values in the prompt. Preserve supplied figures exactly. If none were supplied, give an explicitly hypothetical dataset.',
  email_writing:
    'Ask for the body of an email. Give the writer’s role, recipient, subject and two concrete actions to cover.',
  academic_discussion:
    'Give a professor’s question and two short contrasting student opinions. Ask the learner to respond with their own view and reasons.',
};

const focusTasks: Record<WritingScaffold, string> = {
  taskCompletion: 'Ask the learner to address distinct requirements for a specific purpose and reader.',
  coherenceCohesion: 'Make ordering and connecting ideas central to the task.',
  lexicalResource: 'Ask the learner to describe or distinguish details that call for precise topic vocabulary.',
  grammaticalRangeAccuracy: 'Create a situation that calls for a specific level-appropriate grammar pattern, such as a time shift or comparison.',
};
const hintTasks: Record<WritingScaffold, string> = {
  taskCompletion: 'Help the writer identify the reader, purpose and points to cover with relevant details.',
  coherenceCohesion: 'Suggest how to order and link the ideas in this task.',
  lexicalResource: 'Suggest a precise word or collocation for this topic and explain when it fits.',
  grammaticalRangeAccuracy: 'Point out a useful sentence pattern or grammar check for this task.',
};
const difficultyTasks: Record<Difficulty, string> = {
  guided: 'Narrow the choices and break the request into concrete, manageable steps.',
  standard: 'Give a clear context and let the learner select and organize the supporting details.',
  challenge: 'Increase the reasoning or precision required while staying within this CEFR level and genre.',
};
const missingSource =
  /\b(?:attached|uploaded|provided|following)\s+(?:file|image|photo|picture|diagram|chart|graph|document|pdf)\b|\b(?:image|photo|picture|diagram|chart|graph|document|pdf)\s+(?:above|below|attached)\b|\b(?:look at|refer to|study|examine|see|shown in)\s+(?:the|this)\s+(?:photo|image|picture|chart|diagram|graph)\b/i;
const singleSentence =
  /\b(?:one|1|single)[ -](?:(?:short|complete|simple|English)[ -]){0,2}sentence\b|\b(?:write|compose|make|in) a (?:complete )?sentence\b/i;

const hintStyles: Record<string, string> = {
  A1: 'Use common words and very short sentences. Give one action at a time.',
  A2: 'Use everyday words and short steps linked with and, but or because.',
  B1: 'Use straightforward connected sentences and explain why the example fits.',
  B2: 'Use varied clauses and explain how a choice affects clarity or tone.',
  C1: 'Explain nuanced choices of register and emphasis with precise phrasing.',
  C2: 'Contrast subtle rhetorical effects of idiomatic alternatives for this reader.',
};

export type AdaptiveDraftInput = DraftSource & {
  room: string;
  hintLevel?: string;
  stage: 'pre' | 'practice' | 'post';
  type?: keyof typeof genres;
  focus?: WritingScaffold;
  difficulty?: Difficulty;
};

function adaptiveFormat({ stage, type, focus, difficulty, level, hintLevel = level }: AdaptiveDraftInput) {
  const practice = stage === 'practice';
  const hintCount = practice ? writingScaffolds.length : 0;
  const instructions = [
    practice
      ? 'Create an adaptive writing practice task.'
      : 'Create an independent writing ' +
        stage +
        '-test. Do not include hints, coaching, examples of answers or an outline.',
    'Use only English. Require a response of multiple connected sentences, even at A1. Never ask for a sentence-only answer.',
    'Return one flat JSON object. Put the complete learner-facing prompt, including the situation and all requirements, in "content" as plain text of at most 3000 characters. No HTML, Markdown, or separate metadata fields.',
    type
      ? genres[type]
      : 'Choose an English writing genre suited to the material, CEFR level and learning goal: a paragraph, essay, data description, email or discussion response. State the required form clearly.',
    focus && 'Practice focus: ' + focus + '. ' + focusTasks[focus],
    difficulty && 'Difficulty: ' + difficulty + '. ' + difficultyTasks[difficulty],
    practice &&
      'Also include "hints", an array of exactly four distinct English strings in this order. Each may be shown alone. Make each specific to this task, under 1000 characters, without labels or numbering. Do not write the answer.',
    practice &&
      `For hints only, use CEFR ${hintLevel} English. ${hintStyles[hintLevel]} Keep the task and expected response at CEFR ${level}.
Write 50–70 English words PER hint, aiming for 60. Address the learner directly. Anchor each hint in a concrete detail of the task. Give an actionable step, demonstrate with a short phrase or incomplete sentence frame, then give a specific self-check. Avoid generic encouragement, invented facts and complete answers. Count each hint and revise before returning JSON.`,
    practice && writingScaffolds.map((key, i) => `${i + 1}. ${key}: ${hintTasks[key]}`).join('\n'),
  ]
    .filter(Boolean)
    .join('\n');
  return {
    promptVersion: 'adaptive-question-draft-v4',
    hintCount,
    instructions,
    parse(raw: string) {
      const { draft } = parseDraftFields(raw, {
        maxContent: 3000,
        hintCount,
      });
      for (const hint of draft.hints) {
        const words = hint.match(/[a-z]+(?:[-’'][a-z]+)*/gi)?.length ?? 0;
        if (words < 45 || words > 75) throw Error('Expected about 50–70 words per hint');
      }
      if (singleSentence.test(draft.content)) throw Error('Expected connected writing');
      if (
        [draft.content, ...draft.hints].some(
          (text) => /[\u3400-\u9fff]/.test(text) || missingSource.test(text),
        )
      )
        throw Error('Expected a self-contained English task');
      if (type === 'paragraph_writing' && (draft.content.match(/\d+(?:\.\d+)?/g)?.length ?? 0) < 2)
        throw Error('Missing figures for comparison');
      return draft;
    },
  };
}

export class AdaptiveDraftGenerator {
  private readonly drafts = new PracticeDraftGenerator();

  async generate(teacherId: number, input: AdaptiveDraftInput, signal?: AbortSignal) {
    const { room, stage, type, focus, difficulty, hintLevel = input.level, ...source } = input;
    const variant = focus !== undefined || difficulty !== undefined;
    if (
      typeof hintLevel !== 'string' || !Object.hasOwn(hintStyles, hintLevel) ||
      typeof room !== 'string' ||
      !['pre', 'practice', 'post'].includes(stage) ||
      (type !== undefined && (typeof type !== 'string' || !Object.hasOwn(genres, type))) ||
      (variant &&
        (stage !== 'practice' ||
          !focus ||
          !writingScaffolds.includes(focus) ||
          !difficulty ||
          !difficulties.includes(difficulty))) ||
      Object.hasOwn(source, 'attachImage')
    ) {
      throw new BadRequestException({
        code: 'DRAFT_INPUT',
        message: '請確認寫作題型和測驗階段。替代題須同時選擇練習重點與難度。',
      });
    }
    return this.drafts.generateWithFormat(teacherId, source, adaptiveFormat(input), signal);
  }
}
