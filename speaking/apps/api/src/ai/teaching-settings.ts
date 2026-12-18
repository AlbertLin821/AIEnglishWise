import { z } from 'zod';
export const teachingAiSettings = z.object({
  adviceLimit: z.number().int().min(1).max(3).default(3),
  scoreLimit: z.literal(1).default(1),
  advicePrompt: z.string().trim().max(4000).default(''),
  levelBand: z.enum(['A1','A2','B1','B2','C1','C2']).default('A2'),
  scorePrompt: z.string().trim().max(4000).default(''),
  advicePlan: z.array(z.string().trim().max(2000)).max(20).default([]),
  /** Practice sets: a criterion below this score unlocks its scaffold in the next task. */
  scaffoldThreshold: z.number().int().min(1).max(5).default(4),
}).strict();
export function readTeachingAiSettings(value: unknown) {
  const saved = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const limit = typeof saved.adviceLimit === 'number' && Number.isInteger(saved.adviceLimit) ? saved.adviceLimit : 3;
  const parsed = teachingAiSettings.safeParse({ ...saved, adviceLimit: Math.min(3, Math.max(1, limit)), scoreLimit: 1 });
  return parsed.success ? parsed.data : teachingAiSettings.parse({});
}
