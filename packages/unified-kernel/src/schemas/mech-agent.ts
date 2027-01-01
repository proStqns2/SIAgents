import { z } from 'zod';

/** Providers accepted by the MechAgent server route. */
export const MechProviderSchema = z.enum(['auto', 'gemini', 'arena', 'arena-auto', 'openrouter', 'anthropic']);
export type MechProvider = z.infer<typeof MechProviderSchema>;

export const MechChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(20_000),
}).strict();
export type MechChatMessage = z.infer<typeof MechChatMessageSchema>;

export const MechImageSchema = z.object({
  imageBase64: z.string().min(1).max(2_000_000),
  imageMimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
}).strict();

/**
 * A request never contains credentials. Images are sent as data only when the
 * user explicitly uploads a reference; compilation itself remains client-only.
 */
export const MechRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(20_000),
  provider: MechProviderSchema.optional(),
  history: z.array(MechChatMessageSchema).max(20).optional(),
  currentScadCode: z.string().max(200_000).optional(),
  parameterValues: z.record(z.string(), z.union([z.number().finite(), z.string(), z.boolean()])).refine((values) => Object.keys(values).length <= 100).optional(),
  repairError: z.string().max(10_000).optional(),
  repairPreviousCode: z.string().max(200_000).optional(),
  imageBase64: z.string().min(1).max(2_000_000).optional(),
  imageMimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
}).strict().refine(
  (request) => !request.imageBase64 || request.imageMimeType !== undefined,
  { message: 'imageMimeType est requis avec imageBase64', path: ['imageMimeType'] },
).refine(
  (request) => !request.imageMimeType || request.imageBase64 !== undefined,
  { message: 'imageBase64 est requis avec imageMimeType', path: ['imageBase64'] },
);
export type MechRequest = z.infer<typeof MechRequestSchema>;

const parameterIdentity = {
  name: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/, 'Le nom OpenSCAD doit commencer par une minuscule.'),
  label: z.string().trim().min(1).max(120),
  unit: z.string().trim().max(16).optional(),
  group: z.string().trim().max(80).optional(),
};

export const MechNumberParameterSchema = z.object({
  ...parameterIdentity,
  type: z.literal('number'),
  value: z.number().finite(),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  step: z.number().positive().finite().optional(),
}).strict().refine(
  (parameter) => parameter.min === undefined || parameter.max === undefined || parameter.min <= parameter.max,
  { message: 'min doit être inférieur ou égal à max', path: ['min'] },
);
export type MechNumberParameter = z.infer<typeof MechNumberParameterSchema>;

export const MechBooleanParameterSchema = z.object({
  ...parameterIdentity,
  type: z.literal('boolean'),
  value: z.boolean(),
}).strict();
export type MechBooleanParameter = z.infer<typeof MechBooleanParameterSchema>;

export const MechColorParameterSchema = z.object({
  ...parameterIdentity,
  type: z.literal('color'),
  value: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Une couleur doit être un hexadécimal #RRGGBB.'),
}).strict();
export type MechColorParameter = z.infer<typeof MechColorParameterSchema>;

export const MechSelectParameterSchema = z.object({
  ...parameterIdentity,
  type: z.literal('select'),
  value: z.string().min(1),
  options: z.array(z.object({
    value: z.string().min(1).max(120),
    label: z.string().trim().min(1).max(120),
  }).strict()).min(1).max(100),
}).strict().refine(
  (parameter) => parameter.options.some((option) => option.value === parameter.value),
  { message: 'La valeur sélectionnée doit figurer dans options.', path: ['value'] },
);
export type MechSelectParameter = z.infer<typeof MechSelectParameterSchema>;

export const MechParameterSchema = z.discriminatedUnion('type', [
  MechNumberParameterSchema,
  MechBooleanParameterSchema,
  MechColorParameterSchema,
  MechSelectParameterSchema,
]);
export type MechParameter = z.infer<typeof MechParameterSchema>;
export type MechParameterValue = MechParameter['value'];

export const MechGenerationResultSchema = z.object({
  scadCode: z.string().min(1).max(200_000),
  title: z.string().trim().min(1).max(160),
  summaryFr: z.string().trim().min(1).max(4_000),
  parameters: z.array(MechParameterSchema).max(100),
  materialDefault: z.string().trim().min(1).max(80).optional(),
  warnings: z.array(z.string().max(1_000)).max(100),
  providerUsed: z.enum(['gemini', 'arena', 'arena-auto', 'openrouter', 'anthropic']),
  modelUsed: z.string().trim().min(1).max(160),
}).strict();
export type MechGenerationResult = z.infer<typeof MechGenerationResultSchema>;

/** CADAM's build_parametric_model artifact, kept independent from Supabase. */
export const CadamArtifactSchema = z.object({
  title: z.string().trim().min(1).max(160),
  version: z.string().trim().min(1).max(40).default('v1'),
  code: z.string().min(20).max(200_000),
}).strict();
export type CadamArtifact = z.infer<typeof CadamArtifactSchema>;

export const CadamGenerationResponseSchema = z.object({
  artifact: CadamArtifactSchema,
  message: z.string().trim().min(1).max(4_000),
  providerUsed: z.enum(['gemini', 'arena', 'openrouter', 'anthropic']),
  modelUsed: z.string().trim().min(1).max(160),
}).strict();
export type CadamGenerationResponse = z.infer<typeof CadamGenerationResponseSchema>;

/** The route returns this object directly; the client also accepts an
 * { ok: true, result } envelope for compatibility with older API wrappers. */
export const MechGenerationResponseSchema = z.object({
  ok: z.literal(true),
  result: MechGenerationResultSchema,
}).strict();
export type MechGenerationResponse = z.infer<typeof MechGenerationResponseSchema>;

export const MechErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.unknown().optional(),
  }).strict(),
}).strict();
export type MechError = z.infer<typeof MechErrorSchema>;
