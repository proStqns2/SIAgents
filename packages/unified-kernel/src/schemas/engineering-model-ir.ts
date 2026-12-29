import { z } from 'zod';

/**
 * Représentation Intermédiaire d'Ingénierie (IR). Tout modèle généré par un
 * agent LLM doit satisfaire ce schéma avant d'atteindre un solveur ou le
 * moteur de rendu. C'est la seule porte d'entrée vers la géométrie : un LLM
 * n'écrit jamais de coordonnées directement.
 */
export const EngineeringDomainSchema = z.enum([
  'mechanical',
  'electronics',
  'aerospace',
  'generative',
]);
export type EngineeringDomain = z.infer<typeof EngineeringDomainSchema>;

export const IROperationSchema = z.enum([
  'create_line',
  'create_polyline',
  'create_circle',
  'create_arc',
  'create_rect',
  'create_point',
  'create_text',
  'move',
  'rotate',
  'scale',
  'trim',
  'extend',
  'offset',
  'fillet',
  'extrude',
  'revolve',
  'sweep',
  'loft',
  'boolean_union',
  'boolean_cut',
  'boolean_intersect',
  'solve_kinematics',
  'solve_circuit',
  'solve_orbit',
]);
export type IROperation = z.infer<typeof IROperationSchema>;

export const IRConstraintSchema = z.object({
  type: z.enum([
    'coincident',
    'parallel',
    'perpendicular',
    'tangent',
    'horizontal',
    'vertical',
    'equal_length',
    'equal_radius',
    'distance',
    'angle',
    'concentric',
    'symmetric',
  ]),
  operands: z.array(z.string().min(1)).min(2),
  /** Valeur numérique pour les contraintes dimensionnelles, sinon omise. */
  value: z.number().finite().optional(),
  unit: z.enum(['mm', 'cm', 'm', 'inch', 'deg', 'rad']).optional(),
});
export type IRConstraint = z.infer<typeof IRConstraintSchema>;

export const IRParameterSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
  value: z.number().finite(),
  unit: z.enum(['mm', 'cm', 'm', 'inch', 'deg', 'rad', 'A', 'V', 'ohm', 'kg', 's']),
});
export type IRParameter = z.infer<typeof IRParameterSchema>;

export const IRPrimitiveSchema = z.object({
  /** Référence stable, jamais un id final : l'id document est émis par le store. */
  ref: z.string().regex(/^ref_[a-z0-9_]{1,32}$/),
  operation: IROperationSchema,
  /** Paramètres numériques uniquement — jamais de géométrie sérialisée. */
  parameters: z.array(IRParameterSchema).max(64),
  layerCode: z.string().regex(/^\d{2}([A-Z]{1,4})?$/),
});
export type IRPrimitive = z.infer<typeof IRPrimitiveSchema>;

export const EngineeringModelIRSchema = z.object({
  schemaVersion: z.literal('nexus.ir/v1'),
  domain: EngineeringDomainSchema,
  correlationId: z.string().min(1),
  /** Modèle fournisseur ayant produit l'IR (journalisation transparente). */
  producer: z.string().min(1).max(64),
  primitives: z.array(IRPrimitiveSchema).max(10000),
  constraints: z.array(IRConstraintSchema).max(20000),
  /** Solveur déterministe à appeler, le cas échéant. */
  solver: z
    .enum(['none', 'svd_mobility', 'rk4_orbit', 'spice_dc', 'spice_transient', 'csg_brep', 'fea_simplified'])
    .optional(),
  /** Le producteur doit déclarer explicitement ses incertitudes. */
  assumptions: z.array(z.string().min(1)).max(32),
});
export type EngineeringModelIR = z.infer<typeof EngineeringModelIRSchema>;

export const IRValidationResultSchema = z.object({
  correlationId: z.string(),
  accepted: z.boolean(),
  errors: z.array(
    z.object({
      path: z.string(),
      message: z.string(),
    }),
  ),
  /** Empreinte de schéma validée — utilisée pour rejouer sans re-valider. */
  digest: z.string().optional(),
});
export type IRValidationResult = z.infer<typeof IRValidationResultSchema>;
