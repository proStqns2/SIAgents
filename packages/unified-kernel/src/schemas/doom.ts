import { z } from 'zod';

/** Domaines exposés par le workspace Doom Solutions. */
export const DoomDomainSchema = z.enum(['mechanical', 'electronics', 'civil', 'computing', 'multi']);
export type DoomDomain = z.infer<typeof DoomDomainSchema>;

export const DoomProviderSchema = z.enum(['arena', 'huggingface', 'gemini', 'openrouter']);
export type DoomProvider = z.infer<typeof DoomProviderSchema>;

export const DoomChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(20_000),
}).strict();
export type DoomChatMessage = z.infer<typeof DoomChatMessageSchema>;

export const DoomAskRequestSchema = z.object({
  domain: DoomDomainSchema,
  question: z.string().trim().min(1).max(20_000),
  history: z.array(DoomChatMessageSchema).max(40).default([]),
  provider: DoomProviderSchema.optional(),
}).strict();
export type DoomAskRequest = z.infer<typeof DoomAskRequestSchema>;

export const DoomAskResponseSchema = z.object({
  answer: z.string().trim().min(1).max(50_000),
  modelUsed: z.string().min(1),
  latencyMs: z.number().nonnegative().finite(),
  provider: DoomProviderSchema,
  domain: DoomDomainSchema,
}).strict();
export type DoomAskResponse = z.infer<typeof DoomAskResponseSchema>;

export const DoomProviderHealthSchema = z.object({
  provider: DoomProviderSchema,
  configured: z.boolean(),
  /** null signifie que la connectivité n’a pas encore été sondée. */
  reachable: z.boolean().nullable(),
  model: z.string().nullable(),
  error: z.string().max(500).optional(),
}).strict();
export type DoomProviderHealth = z.infer<typeof DoomProviderHealthSchema>;

export const DoomHealthSchema = z.object({
  providers: z.array(DoomProviderHealthSchema).min(1),
}).strict();
export type DoomHealth = z.infer<typeof DoomHealthSchema>;
