import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

/** Every rule failure is `{ code, ...details }` so clients can branch on `code`. */
export const forbidden = (code: string, details: Record<string, unknown> = {}) => new ForbiddenException({ code, ...details });
export const conflict = (code: string, details: Record<string, unknown> = {}) => new ConflictException({ code, ...details });
export const notFound = () => new NotFoundException({ code: 'NOT_FOUND' });

export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException({ code: 'INVALID_INPUT' });
  return result.data;
}

/** bcrypt only reads the first 72 bytes. */
export const passwordSchema = (min: number) =>
  z
    .string()
    .min(min)
    .refine((p) => Buffer.byteLength(p, 'utf8') <= 72);
