import { z } from 'zod';
export const teachingAiSettings = z.object({
  adviceLimit: z.number().int().min(0).max(20).default(3),
  scoreLimit: z.number().int().min(0).max(20).default(1),
  advicePrompt: z.string().trim().max(4000).default(''),
  scorePrompt: z.string().trim().max(4000).default(''),
  advicePlan: z.array(z.string().trim().max(2000)).max(20).default([]),
}).strict();
export function readTeachingAiSettings(value: unknown) {
  const parsed = teachingAiSettings.safeParse(value ?? {});
  return parsed.success ? parsed.data : teachingAiSettings.parse({});
}
