import { BadRequestException } from '@nestjs/common';
import { scaffolds, type Scaffold } from './adaptive-diagnosis';
import { difficulties, type Difficulty } from './adaptive-routing';
import {
  draftHintInstructions,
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

const focusTasks: Record<Scaffold, string> = {
  understanding: 'Make interpreting the purpose, audience and requested actions central to the task.',
  content: 'Ask the learner to select relevant details and develop an idea with specific evidence.',
  organization: 'Make ordering and connecting ideas central to the task.',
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

export type AdaptiveDraftInput = DraftSource & {
  room: string;
  stage: 'pre' | 'practice' | 'post';
  type?: keyof typeof genres;
  focus?: Scaffold;
  difficulty?: Difficulty;
};

function adaptiveFormat({ stage, type, focus, difficulty }: AdaptiveDraftInput) {
  const practice = stage === 'practice';
  const hintCount = practice ? 3 : 0;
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
    practice && draftHintInstructions + ' Do not write the answer.',
    practice &&
      'Each hint may be shown alone or in any order. Make each independently useful and under 1000 characters.',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    promptVersion: 'adaptive-question-draft-v1',
    hintCount,
    instructions,
    parse(raw: string) {
      const { draft } = parseDraftFields(raw, { maxContent: 3000, hintCount });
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
    const { room, stage, type, focus, difficulty, ...source } = input;
    const variant = focus !== undefined || difficulty !== undefined;
    if (
      typeof room !== 'string' ||
      !['pre', 'practice', 'post'].includes(stage) ||
      (type !== undefined && (typeof type !== 'string' || !Object.hasOwn(genres, type))) ||
      (variant &&
        (stage !== 'practice' ||
          !focus ||
          !scaffolds.includes(focus) ||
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
