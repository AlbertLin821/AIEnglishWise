export interface AssessmentTask {
  id: string;
  taskType: string;
  title: string;
  prompt: string;
  content: unknown;
  timing: unknown;
  aiSettings?: unknown;
  learningMaterial?: unknown;
}

export interface AssessmentUnit {
  index: number;
  prompt: string;
  answerSec: number;
  prepareSec: number;
  readSec: number;
  listenSec: number;
  bufferSec: number;
  studentBudgetSec?: number;
}

export function taskUnits(task: AssessmentTask): AssessmentUnit[] {
  const content = (task.content ?? {}) as {
    completeness?: string; imageUrl?: string; text?: string; question?: string; followUp?: string;
    audio?: Array<{ index: number; url: string; durationSeconds?: number }>;
    questions?: Array<{ pending?: boolean; text?: string | null; answerSec?: number }>;
    sentences?: Array<{ index: number; text?: string | null; answerSec?: number }>;
  };
  const timing = (task.timing ?? {}) as Record<string, number>;
  if (content.completeness === 'pending') return [];
  if (task.taskType === 'DESCRIBE_PICTURE' && !content.imageUrl) return [];
  const entries = content.questions ?? content.sentences;
  const make = (prompt: string, index: number, seconds?: number) => ({
    index, prompt,
    answerSec: Math.max(1, seconds ?? timing.answerSec ?? timing.maxAnswerSec ?? 60),
    prepareSec: Math.max(0, timing.prepareSec ?? 0),
    readSec: Math.max(0, timing.materialReadSec ?? 0),
    listenSec: task.taskType === 'READ_ALOUD' || task.taskType === 'DESCRIBE_PICTURE' ? 0 : Math.ceil(content.audio?.find(audio => audio.index === index)?.durationSeconds ?? Math.max(3, Math.ceil(prompt.split(/\s+/).length / 2))),
    bufferSec: Math.max(0, timing.bufferSec ?? 0),
  });
  if (task.taskType === 'IELTS_PART_3') {
    const prompts = content.questions?.filter((q) => !q.pending && q.text).map((q) => q.text) ?? [content.question ?? task.prompt, content.followUp].filter(Boolean);
    return [{ ...make(prompts[0] ?? task.prompt, 0, 180), listenSec: 0, studentBudgetSec: 180 }];
  }
  if (Array.isArray(entries)) return entries.flatMap((item, position) =>
    ('pending' in item && item.pending) || !item.text ? [] : [make(item.text, 'index' in item ? item.index - 1 : position, item.answerSec)],
  );
  return [make(content.text ?? content.question ?? task.prompt, 0)];
}

export const PHASES = ['reading', 'listening', 'preparing', 'answering', 'buffer'] as const;
export type AssessmentPhase = typeof PHASES[number] | 'complete';
export function phaseAt(unit: AssessmentUnit, startedAt: number, now: number) {
  let cursor = startedAt;
  for (const [phase, seconds] of [
    ['reading', unit.readSec], ['listening', unit.listenSec], ['preparing', unit.prepareSec],
    ['answering', unit.answerSec], ['buffer', unit.bufferSec],
  ] as const) {
    if (phase === 'answering' && unit.studentBudgetSec) return { phase: 'answering' as AssessmentPhase, endsAt: Number.POSITIVE_INFINITY, remaining: unit.studentBudgetSec };
    cursor += seconds * 1000;
    if (now < cursor) return { phase: phase as AssessmentPhase, endsAt: cursor, remaining: Math.ceil((cursor - now) / 1000) };
  }
  return { phase: 'complete' as AssessmentPhase, endsAt: cursor, remaining: 0 };
}
