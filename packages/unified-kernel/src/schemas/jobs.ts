import { z } from 'zod';
import { BlueprintDomainSchema, CadMaterialSchema, EngineeringBlueprintSchema, EngineeringChatMessageSchema } from './engineering-blueprint.js';

const FiniteNumberSchema = z.number().finite();
const Vec3TupleSchema = z.tuple([FiniteNumberSchema, FiniteNumberSchema, FiniteNumberSchema]);
const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const JobEngineSchema = z.enum(['jscad', 'cadquery', 'openscad', 'blender', 'mermaid', 'd2', 'graph']);
export type JobEngine = z.infer<typeof JobEngineSchema>;

export const JobProviderSchema = z.enum(['arena', 'openrouter', 'gemini', 'huggingface']);
export type JobProvider = z.infer<typeof JobProviderSchema>;

/** IR deterministic pour les pièces paramétriques supportées sans appel IA. */
export const PlateIRSchema = z.object({
  schemaVersion: z.literal('siagents.plate-ir/v1'),
  domain: z.literal('cad3d'),
  title: z.string().min(1).max(160),
  units: z.literal('mm'),
  length: z.number().finite().positive(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  holeCount: z.literal(4),
  holeDiameter: z.number().finite().positive(),
  edgeInset: z.number().finite().positive(),
  material: CadMaterialSchema,
}).strict();
export type PlateIR = z.infer<typeof PlateIRSchema>;

/** Une IR IA est un blueprint Zod existant ; une IR déterministe est une PlateIR. */
export const GenerationIRSchema = z.union([PlateIRSchema, EngineeringBlueprintSchema]);
export type GenerationIR = z.infer<typeof GenerationIRSchema>;

export const JobRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(20_000),
  domain: BlueprintDomainSchema.default('cad3d'),
  engine: JobEngineSchema.optional(),
  provider: JobProviderSchema.optional(),
  history: z.array(EngineeringChatMessageSchema).max(40).optional(),
  previousJson: z.string().max(1_000_000).optional(),
  imageBase64: z.string().min(1).max(2_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Base64 pur attendu').optional(),
  imageMimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
}).strict().superRefine((request, context) => {
  if ((request.imageBase64 === undefined) !== (request.imageMimeType === undefined)) {
    context.addIssue({ code: 'custom', path: ['imageMimeType'], message: 'imageBase64 et imageMimeType doivent être fournis ensemble' });
  }
  if (request.imageBase64 && request.imageBase64.length % 4 !== 0) {
    context.addIssue({ code: 'custom', path: ['imageBase64'], message: 'La chaîne Base64 doit avoir une longueur multiple de 4' });
  }
});
export type JobRequest = z.infer<typeof JobRequestSchema>;

export const JobStatusSchema = z.enum(['queued', 'running', 'succeeded', 'failed']);
export type JobStatus = z.infer<typeof JobStatusSchema>;
export const JobQueueBackendSchema = z.enum(['memory-local', 'redis']);
export type JobQueueBackend = z.infer<typeof JobQueueBackendSchema>;

export const JobAcceptedSchema = z.object({
  jobId: z.string().min(1),
  status: z.literal('queued'),
  streamUrl: z.string().min(1),
  statusUrl: z.string().min(1),
  queueBackend: JobQueueBackendSchema,
  persistent: z.literal(false),
}).strict();
export type JobAccepted = z.infer<typeof JobAcceptedSchema>;

export const JobArtifactSchema = z.object({
  format: z.enum(['stl', 'obj', 'glb', 'jscad', 'svg', 'png']),
  mimeType: z.string().min(1).max(80),
  url: z.string().min(1),
  dataBase64: z.string().max(8_000_000),
  byteSize: z.number().int().nonnegative().max(6_000_000),
  sha256: DigestSchema,
}).strict();
export type JobArtifact = z.infer<typeof JobArtifactSchema>;

export const JobResultMetricsSchema = z.object({
  triangles: z.number().int().nonnegative(),
  boundingBoxMm: z.object({ min: Vec3TupleSchema, max: Vec3TupleSchema }).strict().nullable(),
  volumeMm3: z.number().finite().nonnegative().nullable(),
  manifold: z.boolean().nullable(),
  repairAttempts: z.number().int().min(0).max(3),
  durationMs: z.number().finite().nonnegative(),
  cacheHit: z.boolean(),
}).strict();
export type JobMetrics = z.infer<typeof JobResultMetricsSchema>;

export const JobErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
}).strict();
export type JobError = z.infer<typeof JobErrorSchema>;

export const JobResultSchema = z.object({
  schemaVersion: z.literal('siagents.job/v1'),
  jobId: z.string().min(1),
  status: z.enum(['succeeded', 'failed']),
  domain: BlueprintDomainSchema,
  engine: JobEngineSchema,
  sourceCode: z.string().max(1_000_000),
  artifacts: z.array(JobArtifactSchema).max(6),
  metrics: JobResultMetricsSchema,
  logs: z.array(z.string().max(4_000)).max(100),
  blueprint: EngineeringBlueprintSchema.optional(),
  error: JobErrorSchema.optional(),
}).strict();
export type JobResult = z.infer<typeof JobResultSchema>;

export const JobStatusResponseSchema = z.object({
  jobId: z.string().min(1),
  status: JobStatusSchema,
  result: JobResultSchema.optional(),
  error: JobErrorSchema.optional(),
  queueBackend: JobQueueBackendSchema,
  persistent: z.literal(false),
}).strict();
export type JobStatusResponse = z.infer<typeof JobStatusResponseSchema>;
