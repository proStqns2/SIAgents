import { z } from 'zod';

export const HealthSchema = z.object({
  status: z.literal('ok'),
  service: z.string().min(1),
  phase: z.number().int().nonnegative(),
});
export type Health = z.infer<typeof HealthSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
