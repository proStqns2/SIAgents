import { z } from 'zod';

const FiniteNumberSchema = z.number().finite();
const PositiveNumberSchema = FiniteNumberSchema.positive();
const NonNegativeNumberSchema = FiniteNumberSchema.nonnegative();

/**
 * Entrées d’un tronçon de conduite en unités SI.
 * Les valeurs par défaut correspondent à de l’eau à 20 °C ; elles restent
 * explicites dans le résultat pour éviter toute ambiguïté de calcul.
 */
export const HydraulicPipeRequestSchema = z.object({
  /** Débit volumique Q en m³/s. */
  flowRate: NonNegativeNumberSchema,
  /** Diamètre intérieur D en m. */
  diameter: PositiveNumberSchema,
  /** Longueur de la conduite L en m. */
  length: NonNegativeNumberSchema,
  /** Rugosité absolue de paroi en m. */
  roughness: NonNegativeNumberSchema.default(0),
  /** Somme des coefficients de pertes singulières K. */
  minorLossCoefficient: NonNegativeNumberSchema.default(0),
  /** Dénivelé statique pris en charge par la pompe, en m. */
  staticHead: FiniteNumberSchema.default(0),
  /** Masse volumique en kg/m³. */
  density: PositiveNumberSchema.default(998),
  /** Viscosité cinématique en m²/s. */
  kinematicViscosity: PositiveNumberSchema.default(1e-6),
  /** Rendement global pompe + moteur, dans ]0; 1]. */
  pumpEfficiency: FiniteNumberSchema.positive().max(1).default(0.65),
  /** Vitesse maximale conseillée en m/s, utilisée pour les alertes. */
  maxVelocity: PositiveNumberSchema.default(3),
}).strict();

export const HydraulicFlowRegimeSchema = z.enum(['zero', 'laminar', 'transition', 'turbulent']);
export type HydraulicFlowRegime = z.infer<typeof HydraulicFlowRegimeSchema>;

export const HydraulicWarningSchema = z.enum([
  'zero_flow',
  'transition_regime',
  'high_velocity',
  'negative_pump_head',
  'high_relative_roughness',
]);

export const HydraulicPipeResultSchema = z.object({
  schemaVersion: z.literal('nexus.hydraulic-pipe/v1'),
  model: z.literal('darcy-weisbach/swamee-jain/v1'),
  units: z.object({
    flowRate: z.literal('m3/s'),
    diameter: z.literal('m'),
    length: z.literal('m'),
    velocity: z.literal('m/s'),
    head: z.literal('m'),
    pressure: z.literal('Pa'),
    power: z.literal('W'),
  }).strict(),
  inputs: HydraulicPipeRequestSchema,
  derived: z.object({
    area: FiniteNumberSchema.nonnegative(),
    velocity: FiniteNumberSchema.nonnegative(),
    reynolds: FiniteNumberSchema.nonnegative(),
    flowRegime: HydraulicFlowRegimeSchema,
    relativeRoughness: FiniteNumberSchema.nonnegative(),
    frictionFactor: FiniteNumberSchema.nonnegative(),
    velocityHead: FiniteNumberSchema.nonnegative(),
    frictionHeadLoss: FiniteNumberSchema.nonnegative(),
    minorHeadLoss: FiniteNumberSchema.nonnegative(),
    totalHeadLoss: FiniteNumberSchema.nonnegative(),
    pumpHead: FiniteNumberSchema,
    pressureDrop: FiniteNumberSchema.nonnegative(),
    waterPower: FiniteNumberSchema,
    electricPower: FiniteNumberSchema,
  }).strict(),
  checks: z.object({
    continuityError: FiniteNumberSchema.nonnegative(),
    allFinite: z.boolean(),
  }).strict(),
  warnings: z.array(HydraulicWarningSchema).max(8),
}).strict();

export type HydraulicPipeRequest = z.infer<typeof HydraulicPipeRequestSchema>;
export type HydraulicPipeResult = z.infer<typeof HydraulicPipeResultSchema>;
export type HydraulicWarning = z.infer<typeof HydraulicWarningSchema>;
