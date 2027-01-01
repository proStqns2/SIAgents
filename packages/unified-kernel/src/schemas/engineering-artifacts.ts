import { z } from 'zod';
import { EngineeringBlueprintSchema } from './engineering-blueprint.js';

const FiniteNumberSchema = z.number().finite();
const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const EngineeringArtifactFormatSchema = z.enum(['stl', 'obj', 'glb', 'jscad', 'svg', 'png']);
export type EngineeringArtifactFormat = z.infer<typeof EngineeringArtifactFormatSchema>;

export const EngineeringArtifactRequestSchema = z.object({
  blueprint: EngineeringBlueprintSchema,
  formats: z.array(EngineeringArtifactFormatSchema).min(1).max(6).default(['stl', 'obj', 'glb', 'jscad', 'png']),
  parameterValues: z.record(z.string(), FiniteNumberSchema).optional(),
  /** Confirmation applicative émise par le parcours HITL du client. */
  hitlConfirmed: z.literal(true),
}).strict().superRefine((request, context) => {
  if (new Set(request.formats).size !== request.formats.length) {
    context.addIssue({ code: 'custom', path: ['formats'], message: 'Les formats doivent être uniques' });
  }
  if (Object.keys(request.parameterValues ?? {}).length > 64) {
    context.addIssue({ code: 'custom', path: ['parameterValues'], message: 'Maximum 64 paramètres' });
  }
});

export const EngineeringArtifactSchema = z.object({
  format: EngineeringArtifactFormatSchema,
  mimeType: z.string().min(1).max(80),
  dataBase64: z.string().max(8_000_000),
  byteSize: z.number().int().nonnegative().max(6_000_000),
  sha256: DigestSchema,
}).strict();

export const EngineeringArtifactResultSchema = z.object({
  schemaVersion: z.literal('nexus.engineering-artifacts/v1'),
  blueprintDigest: DigestSchema,
  artifacts: z.array(EngineeringArtifactSchema).min(1).max(6),
  triangleCount: z.number().int().nonnegative(),
  bounds: z.object({
    min: z.tuple([FiniteNumberSchema, FiniteNumberSchema, FiniteNumberSchema]),
    max: z.tuple([FiniteNumberSchema, FiniteNumberSchema, FiniteNumberSchema]),
  }).strict().nullable(),
  parameters: z.record(z.string(), FiniteNumberSchema),
  hitl: z.object({
    required: z.literal(true),
    status: z.literal('accepted'),
  }).strict(),
}).strict();

export type EngineeringArtifactRequest = z.infer<typeof EngineeringArtifactRequestSchema>;
export type EngineeringArtifact = z.infer<typeof EngineeringArtifactSchema>;
export type EngineeringArtifactResult = z.infer<typeof EngineeringArtifactResultSchema>;
