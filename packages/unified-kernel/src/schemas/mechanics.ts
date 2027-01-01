import { z } from 'zod';

const finite = z.number().finite();
const positive = z.number().finite().positive();
const nonnegative = z.number().finite().nonnegative();
const Vec2Schema = z.tuple([finite, finite]);
const IdSchema = z.string().trim().min(1).max(64);

/** Dimensions acceptées par le builder : rayon, côté 2D, ou boîte 3D. */
export const MechanicalSizeSchema = z.union([
  positive,
  z.tuple([positive, positive]),
  z.tuple([positive, positive, positive]),
  z.object({
    width: positive,
    height: positive,
    depth: positive.optional(),
  }).strict(),
]);
export type MechanicalSize = z.infer<typeof MechanicalSizeSchema>;

export const MechanicalUncertaintySchema = z.object({
  /** Écart-type relatif de la masse, en pourcentage. */
  massRelPct: nonnegative.max(100),
  /** Demi-largeur uniforme de la position initiale, en mètres. */
  posAbs: nonnegative,
  /** Demi-largeur uniforme de la vitesse initiale, en m/s. */
  velAbs: nonnegative,
}).strict();
export type MechanicalUncertainty = z.infer<typeof MechanicalUncertaintySchema>;

export const MechanicalBodySchema = z.object({
  id: IdSchema,
  label: z.string().trim().min(1).max(32),
  massKg: positive.max(100_000),
  shape: z.enum(['box', 'sphere']),
  size: MechanicalSizeSchema,
  initialPos: Vec2Schema,
  initialVel: Vec2Schema,
  uncertainty: MechanicalUncertaintySchema.optional(),
}).strict();
export type MechanicalBody = z.infer<typeof MechanicalBodySchema>;

export const MechanicalSurfaceSchema = z.object({
  id: IdSchema.optional(),
  kind: z.enum(['inclined_plane', 'rail']).optional(),
  angleDeg: finite.min(-80).max(80),
  length: positive.max(1_000),
  muStatic: nonnegative.max(10),
  muDynamic: nonnegative.max(10),
  /** Écart-type normal de μ, borné à une valeur physiquement positive. */
  muUncertaintyAbs: nonnegative.default(0),
}).strict();
export type MechanicalSurface = z.infer<typeof MechanicalSurfaceSchema>;

export const MechanicalSpringConstraintSchema = z.object({
  id: IdSchema,
  type: z.literal('spring'),
  bodyId: IdSchema.optional(),
  bodyIds: z.tuple([IdSchema, IdSchema]).optional(),
  k: positive.max(1_000_000),
  restLength: nonnegative.max(1_000),
  dampingC: nonnegative.max(1_000_000),
}).strict();

export const MechanicalStringConstraintSchema = z.object({
  id: IdSchema,
  type: z.enum(['string', 'inextensible_string']),
  bodyIds: z.tuple([IdSchema, IdSchema]),
}).strict();

export const MechanicalPulleyConstraintSchema = z.object({
  id: IdSchema,
  type: z.literal('pulley'),
  bodyIds: z.tuple([IdSchema, IdSchema]),
  radius: positive.max(100),
  /** Inertie de poulie J ; zéro correspond à une poulie idéale. */
  inertiaJ: nonnegative.max(1_000_000).default(0),
}).strict();

export const MechanicalPivotConstraintSchema = z.object({
  id: IdSchema,
  type: z.literal('pivot'),
  bodyId: IdSchema.optional(),
  anchor: Vec2Schema,
  length: positive.max(1_000),
  /** Coefficient de couple visqueux, en N·m·s. */
  dampingC: nonnegative.max(1_000_000).default(0),
}).strict();

export const MechanicalConstraintSchema = z.discriminatedUnion('type', [
  MechanicalSpringConstraintSchema,
  MechanicalStringConstraintSchema,
  MechanicalPulleyConstraintSchema,
  MechanicalPivotConstraintSchema,
]);
export type MechanicalConstraint = z.infer<typeof MechanicalConstraintSchema>;

export const MechanicalExternalForceSchema = z.object({
  id: IdSchema,
  label: z.string().trim().min(1).max(32),
  /** Magnitude en N, ou impulsion équivalente pour le schedule impulse. */
  magnitude: nonnegative.max(1_000_000),
  angleDeg: finite,
  bodyId: IdSchema.optional(),
  schedule: z.enum(['constant', 'sinusoidal', 'impulse']),
  frequencyHz: positive.max(10_000).optional(),
}).strict();
export type MechanicalExternalForce = z.infer<typeof MechanicalExternalForceSchema>;

export const MechanicalEnvironmentSchema = z.object({
  gravity: nonnegative.max(100),
  /** Coefficient de traînée quadratique, en kg/m. */
  airDrag: nonnegative.max(1_000),
  planetPreset: z.enum(['earth', 'mars', 'moon', 'custom']),
}).strict();
export type MechanicalEnvironment = z.infer<typeof MechanicalEnvironmentSchema>;

export const MechanicalFrameSchema = z.object({
  origin: Vec2Schema,
  angleRad: finite,
  axisLabel: z.tuple([z.literal('x'), z.literal('y')]),
}).strict();
export type MechanicalFrame = z.infer<typeof MechanicalFrameSchema>;

export const MechanicalSimulationConfigSchema = z.object({
  dt: positive.max(0.1),
  durationS: positive.max(120),
  solver: z.literal('rk4'),
  monteCarloRuns: z.number().int().min(1).max(2_000),
}).strict();
export type MechanicalSimulationConfig = z.infer<typeof MechanicalSimulationConfigSchema>;

export const MechanicalPresetTypeSchema = z.enum([
  'inclined_plane',
  'spring_mass_damper',
  'pendulum',
  'atwood_pulley',
  'projectile',
  'custom',
]);
export type MechanicalPresetType = z.infer<typeof MechanicalPresetTypeSchema>;

/**
 * Source unique de vérité du laboratoire. Les objets sont stricts : une clé
 * inconnue est refusée au lieu d'être silencieusement ignorée par un solveur.
 */
export const MechanicalSceneSchema = z.object({
  schemaVersion: z.literal('nexus.mechanics-scene/v1').default('nexus.mechanics-scene/v1'),
  presetType: MechanicalPresetTypeSchema,
  environment: MechanicalEnvironmentSchema,
  frame: MechanicalFrameSchema,
  bodies: z.array(MechanicalBodySchema).min(1).max(16),
  surfaces: z.array(MechanicalSurfaceSchema).max(32).default([]),
  constraints: z.array(MechanicalConstraintSchema).max(64).default([]),
  externalForces: z.array(MechanicalExternalForceSchema).max(32).default([]),
  simulationConfig: MechanicalSimulationConfigSchema,
}).strict().superRefine((scene, context) => {
  const bodyIds = new Set<string>();
  for (const [index, body] of scene.bodies.entries()) {
    if (bodyIds.has(body.id)) {
      context.addIssue({ code: 'custom', path: ['bodies', index, 'id'], message: 'Identifiant de solide dupliqué.' });
    }
    bodyIds.add(body.id);
  }
  const constraintIds = new Set<string>();
  for (const [index, constraint] of scene.constraints.entries()) {
    if (constraintIds.has(constraint.id)) {
      context.addIssue({ code: 'custom', path: ['constraints', index, 'id'], message: 'Identifiant de contrainte dupliqué.' });
    }
    constraintIds.add(constraint.id);
    const references = 'bodyId' in constraint && constraint.bodyId
      ? [constraint.bodyId]
      : 'bodyIds' in constraint ? constraint.bodyIds ?? [] : [];
    for (const bodyId of references) {
      if (!bodyIds.has(bodyId)) {
        context.addIssue({ code: 'custom', path: ['constraints', index], message: `Solide inconnu : ${bodyId}` });
      }
    }
  }
  for (const [index, force] of scene.externalForces.entries()) {
    if (force.bodyId && !bodyIds.has(force.bodyId)) {
      context.addIssue({ code: 'custom', path: ['externalForces', index, 'bodyId'], message: `Solide inconnu : ${force.bodyId}` });
    }
    if (force.schedule === 'sinusoidal' && force.frequencyHz === undefined) {
      context.addIssue({ code: 'custom', path: ['externalForces', index, 'frequencyHz'], message: 'Une force sinusoïdale exige une fréquence.' });
    }
  }
});

/** Nom IR utilisé par l’atelier et les routes API. */
export const MechanicalSceneIRSchema = MechanicalSceneSchema;
export type MechanicalSceneIR = z.infer<typeof MechanicalSceneSchema>;
export type MechanicalScene = MechanicalSceneIR;

export const MechanicsMetricValueSchema = z.union([
  finite,
  z.string().max(300),
  z.boolean(),
]);
export type MechanicsMetricValue = z.infer<typeof MechanicsMetricValueSchema>;

export const MechanicsChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(30_000),
}).strict();
export type MechanicsChatMessage = z.infer<typeof MechanicsChatMessageSchema>;

/** Les patchs sont des chemins de champs physiques, jamais du HTML ou du code. */
export const MechanicsPatchSchema = z.record(z.string(), z.unknown()).refine(
  (patch) => Object.keys(patch).length <= 32,
  { message: 'Un patch peut contenir au maximum 32 modifications.' },
);
export type MechanicsPatch = z.infer<typeof MechanicsPatchSchema>;

export const MechanicsAskRequestSchema = z.object({
  question: z.string().trim().min(1).max(20_000),
  sceneIR: MechanicalSceneSchema,
  summaryMetrics: z.record(z.string(), MechanicsMetricValueSchema),
  history: z.array(MechanicsChatMessageSchema).max(40).default([]),
}).strict();
export type MechanicsAskRequest = z.infer<typeof MechanicsAskRequestSchema>;

export const MechanicsAskResponseSchema = z.object({
  answer: z.string().min(1).max(50_000),
  modelUsed: z.string().min(1),
  latencyMs: z.number().nonnegative().finite(),
  suggestedPatch: MechanicsPatchSchema.optional(),
  summaryMetrics: z.record(z.string(), MechanicsMetricValueSchema),
}).strict();
export type MechanicsAskResponse = z.infer<typeof MechanicsAskResponseSchema>;
