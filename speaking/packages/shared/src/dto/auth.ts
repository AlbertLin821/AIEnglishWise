import { z } from 'zod';

import { LOCALES } from '../locales.js';

export const emailSchema = z.string().trim().toLowerCase().email();

export const passwordSchema = z.string().min(8, 'passwordTooShort').max(128, 'passwordTooLong');

export const localeSchema = z.enum(LOCALES);

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1, 'nameRequired').max(80, 'nameTooLong'),
  locale: localeSchema.optional(),
});

// Preserve the spelling of student IDs and normalize existing email logins.
export const accountSchema = z.string().trim().min(1).max(254)
  .regex(/^[^\s\x00-\x1f\x7f]+$/)
  .transform(value => value.includes('@') ? value.toLowerCase() : value);

export const loginSchema = z.object({
  email: accountSchema,
  password: z.string().min(1, 'passwordRequired'),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  locale: localeSchema.optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export interface AuthUser {
  role?: 'STUDENT' | 'TEACHER' | 'ADMIN';
  id: string;
  email: string;
  name: string;
  locale: string;
  level: string | null;
}

export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  /** refresh token 以 HttpOnly cookie 下發，不放在 JSON 裡。 */
  expiresIn: number;
}
