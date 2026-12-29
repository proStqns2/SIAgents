import { z } from 'zod';

export * from './schemas/api.js';
export * from './schemas/commands.js';
export * from './schemas/document.js';
export * from './schemas/engineering-model-ir.js';
export * from './schemas/engineering-blueprint.js';
export * from './schemas/layer.js';
export * from './schemas/primitives.js';

/** Valeur JSON récursive : les payloads ne peuvent pas contenir de fonction, de Date ou de undefined. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).every(isJsonValue);
  }
  return false;
}

export const JsonValueSchema = z.custom<JsonValue>(isJsonValue, {
  message: 'La valeur doit être du JSON fini et sérialisable',
});
export const JsonObjectSchema = z.record(z.string(), JsonValueSchema);

export const Vec3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});
export type Vec3 = z.infer<typeof Vec3Schema>;

export const KinematicFrameSchema = z.object({
  origin: Vec3Schema,
  xAxis: Vec3Schema,
  yAxis: Vec3Schema,
  zAxis: Vec3Schema,
});
export type KinematicFrame = z.infer<typeof KinematicFrameSchema>;

export const EquivalenceClassSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(64),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export type EquivalenceClass = z.infer<typeof EquivalenceClassSchema>;

export const KinematicLinkSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1).max(64),
  family: z.enum(['iso3952', 'transmission']).optional(),
  point: Vec3Schema,
  axis: Vec3Schema.optional(),
  solidA: z.string().min(1),
  solidB: z.string().min(1),
  dof: z.number().int().min(0).max(5),
});
export type KinematicLink = z.infer<typeof KinematicLinkSchema>;

export const DofAnalysisSchema = z.object({
  gamma: z.number().finite(),
  Ic: z.number().finite(),
  Ec: z.number().finite(),
  rc: z.number().finite(),
  m: z.number().finite(),
  h: z.number().finite(),
  grubler: z.number().finite(),
  divergenceWarning: z.boolean(),
  divergenceMessage: z.string().optional(),
  tolerance: z.number().nonnegative().optional(),
  singularValues: z.array(z.number().finite()).optional(),
});
export type DofAnalysis = z.infer<typeof DofAnalysisSchema>;

export const KinematicModelIRSchema = z.object({
  schemaVersion: z.literal('nexus.kinematic/v1'),
  frame: KinematicFrameSchema,
  equivalenceClasses: z.array(EquivalenceClassSchema),
  links: z.array(KinematicLinkSchema),
  dofAnalysis: DofAnalysisSchema,
});
export type KinematicModelIR = z.infer<typeof KinematicModelIRSchema>;

export const ComplexNumberSchema = z.object({
  re: z.number().finite(),
  im: z.number().finite(),
});
export type ComplexNumber = z.infer<typeof ComplexNumberSchema>;

export const CircuitNodeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(64).optional(),
});
export type CircuitNode = z.infer<typeof CircuitNodeSchema>;

export const CircuitComponentKindSchema = z.enum([
  'R',
  'L',
  'C',
  'V',
  'I',
  'D',
  'OPAMP',
  'GND',
  'PROBE',
]);
export type CircuitComponentKind = z.infer<typeof CircuitComponentKindSchema>;

export const CircuitComponentSchema = z.object({
  id: z.string().min(1),
  kind: CircuitComponentKindSchema,
  terminals: z.array(z.string().min(1)).min(1).max(8),
  value: z.union([z.number().finite(), ComplexNumberSchema]).optional(),
  parameters: JsonObjectSchema.optional(),
});
export type CircuitComponent = z.infer<typeof CircuitComponentSchema>;

export const CircuitProbeSchema = z.object({
  id: z.string().min(1),
  node: z.string().min(1),
  kind: z.enum(['voltage', 'current']),
});
export type CircuitProbe = z.infer<typeof CircuitProbeSchema>;

export const CircuitNetlistIRSchema = z.object({
  schemaVersion: z.literal('nexus.circuit/v1'),
  nodes: z.array(CircuitNodeSchema),
  components: z.array(CircuitComponentSchema),
  analysisType: z.enum(['dc', 'ac', 'transient']),
  probes: z.array(CircuitProbeSchema),
});
export type CircuitNetlistIR = z.infer<typeof CircuitNetlistIRSchema>;

export const ParametricParameterSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
  value: z.number().finite(),
  unit: z.string().min(1).max(16).optional(),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
});
export type ParametricParameter = z.infer<typeof ParametricParameterSchema>;

export const MaterialSchema = z.object({
  density: z.number().nonnegative().finite(),
  youngModulus: z.number().nonnegative().finite(),
  albedo: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  metalness: z.number().min(0).max(1),
  roughness: z.number().min(0).max(1),
});
export type Material = z.infer<typeof MaterialSchema>;

export const ParametricSolidIRSchema = z.object({
  schemaVersion: z.literal('nexus.solid/v1'),
  units: z.literal('mm'),
  codeLang: z.enum(['jscad', 'scad']),
  sourceCode: z.string().min(1).max(1_000_000),
  params: z.array(ParametricParameterSchema),
  material: MaterialSchema,
});
export type ParametricSolidIR = z.infer<typeof ParametricSolidIRSchema>;

export const AgentNodeKindSchema = z.enum([
  'trigger',
  'agent',
  'code',
  'solver',
  'viewport',
  'condition',
  'respond',
  'subnode',
]);
export type AgentNodeKind = z.infer<typeof AgentNodeKindSchema>;

export const AgentNodeSchema = z.object({
  id: z.string().min(1),
  kind: AgentNodeKindSchema,
  name: z.string().min(1).max(128),
  config: JsonObjectSchema.default({}),
});
export type AgentNode = z.infer<typeof AgentNodeSchema>;

export const AgentEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
});
export type AgentEdge = z.infer<typeof AgentEdgeSchema>;

export const AgentWorkflowIRSchema = z.object({
  schemaVersion: z.literal('nexus.workflow/v1'),
  nodes: z.array(AgentNodeSchema),
  edges: z.array(AgentEdgeSchema),
  active: z.boolean(),
  webhookPath: z.string().regex(/^\/webhook\/[A-Za-z0-9_-]+\/chat$/),
});
export type AgentWorkflowIR = z.infer<typeof AgentWorkflowIRSchema>;

export const TerminalCommandActionSchema = z.enum([
  'CREATE_LINK',
  'UPDATE_PARAM',
  'GENERATE_SCHEMATIC',
  'VERIFY_MOBILITY',
  'SYNC_3D',
  'RUN_MNA',
  'EXPORT',
]);
export type TerminalCommandAction = z.infer<typeof TerminalCommandActionSchema>;

export const TerminalCommandIRSchema = z.object({
  schemaVersion: z.literal('nexus.terminal/v1'),
  source: z.enum(['cli', 'gui', 'agent', 'external']),
  action: TerminalCommandActionSchema,
  payload: JsonObjectSchema,
  timestamp: z.string().datetime({ offset: true }),
  correlationId: z.string().min(1),
});
export type TerminalCommandIR = z.infer<typeof TerminalCommandIRSchema>;

export const VersionSchema = z.object({
  build: z.string().min(1),
  sha: z.string().min(1),
  branch: z.string().min(1),
  date: z.string().min(1),
  env: z.string().min(1),
});
export type Version = z.infer<typeof VersionSchema>;
