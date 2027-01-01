import { z } from 'zod';
import { JsonObjectSchema, JsonValueSchema } from './json.js';

export interface MakeValidationIssue {
  path: string;
  message: string;
}

interface MakeZodIssue {
  code: string;
  path: unknown[];
  message: string;
  keys?: string[];
  errors?: unknown;
}

function makeIssuePath(parts: unknown[]): string {
  return parts.map(String).join('.') || 'root';
}

function nestedMakeIssueBranches(issue: MakeZodIssue): MakeZodIssue[][] | null {
  if (!Array.isArray(issue.errors)) return null;
  return issue.errors.flatMap((branch) => Array.isArray(branch) ? [branch as MakeZodIssue[]] : []);
}

function makeIssueDepth(issue: MakeZodIssue): number {
  const branches = nestedMakeIssueBranches(issue);
  if (branches) return Math.max(0, ...branches.flat().map(makeIssueDepth));
  if (issue.code === 'unrecognized_keys') return 100 + issue.path.length;
  return issue.path.length;
}

function detailMakeIssue(issue: MakeZodIssue, prefix: unknown[]): MakeValidationIssue[] {
  const pathParts = [...prefix, ...issue.path];
  if (issue.code === 'unrecognized_keys') {
    return (issue.keys ?? []).map((key) => ({
      path: makeIssuePath([...pathParts, key]),
      message: issue.message,
    }));
  }
  const branches = nestedMakeIssueBranches(issue);
  if (branches && branches.length > 0) {
    // Zod 4 place les branches d’une union dans `errors`. Conserver la
    // branche la plus précise donne par exemple result.summaryFr plutôt que
    // le seul chemin générique result.
    const scores = branches.map((branch) => Math.max(0, ...branch.map(makeIssueDepth)));
    const bestScore = Math.max(...scores);
    return branches
      .filter((_branch, index) => scores[index] === bestScore)
      .flatMap((branch) => branch.flatMap((nested) => detailMakeIssue(nested, pathParts)));
  }
  return [{ path: makeIssuePath(pathParts), message: issue.message }];
}

/** Chemins Zod lisibles, y compris dans les unions et objets stricts. */
export function makeValidationIssues(error: z.ZodError, prefix: unknown[] = []): MakeValidationIssue[] {
  return (error.issues as unknown as MakeZodIssue[]).flatMap((issue) => detailMakeIssue(issue, prefix));
}

/** Domaines exposés par l’orchestrateur Make, sans modifier les blueprints historiques. */
export const MakeDomainSchema = z.enum(['cad3d', 'mechanical', 'electronics', 'sysml', 'workflow', 'multi']);
export type MakeDomain = z.infer<typeof MakeDomainSchema>;

/** Le sélecteur de l’Atelier accepte Make en plus des deux providers IA historiques. */
export const AtelierProviderSchema = z.enum(['arena', 'huggingface', 'make']);
export type AtelierProvider = z.infer<typeof AtelierProviderSchema>;

export const MakeUnitsSchema = z.enum(['mm', 'cm', 'm', 'inch']);
export type MakeUnits = z.infer<typeof MakeUnitsSchema>;

export const MakeConstraintsSchema = z.union([
  z.string().trim().min(1).max(4_000),
  z.array(z.string().trim().min(1).max(1_000)).max(100),
]);
export const MakeParametersSchema = z.object({
  units: MakeUnitsSchema,
  material: z.string().trim().min(1).max(120),
  constraints: MakeConstraintsSchema,
}).strict();
export type MakeParameters = z.infer<typeof MakeParametersSchema>;

function referenceImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:')
      && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Contrat strict du POST envoyé au scénario Make. Aucun secret n’y est placé. */
export const MakeRequestSchema = z.object({
  jobId: z.string().trim().min(1).max(120),
  domain: MakeDomainSchema,
  prompt: z.string().trim().min(1).max(20_000),
  parameters: MakeParametersSchema,
  referenceImageUrl: z.string().trim().max(2_048).refine(referenceImageUrl, {
    message: 'referenceImageUrl doit être une URL HTTP ou HTTPS sans identifiants.',
  }).optional(),
}).strict();
export type MakeRequest = z.infer<typeof MakeRequestSchema>;

const LogObjectSchema = z.object({
  step: z.string().min(1).max(80).optional(),
  stage: z.string().min(1).max(80).optional(),
  message: z.string().min(1).max(4_000).optional(),
  log: z.string().min(1).max(4_000).optional(),
  text: z.string().min(1).max(4_000).optional(),
  timestamp: z.string().max(100).optional(),
  level: z.string().max(40).optional(),
}).strict().refine((value) => value.message !== undefined || value.log !== undefined || value.text !== undefined, {
  message: 'Le journal Make doit contenir message, log ou text.',
});

export const MakeAgentLogSchema = z.union([
  z.string().min(1).max(4_000),
  LogObjectSchema,
]);
export const MakeWarningSchema = z.union([
  z.string().min(1).max(4_000),
  z.object({
    message: z.string().min(1).max(4_000).optional(),
    text: z.string().min(1).max(4_000).optional(),
    code: z.string().min(1).max(80).optional(),
  }).strict().refine((value) => value.message !== undefined || value.text !== undefined, {
    message: 'L’avertissement Make doit contenir message ou text.',
  }),
]);

/**
 * Enveloppe externe acceptée. `output` et `data` sont des alias explicitement
 * pris en charge pour les scénarios Make ; les champs inconnus sont refusés.
 */
export const MakeWebhookPayloadSchema = z.object({
  result: JsonValueSchema.optional(),
  output: JsonValueSchema.optional(),
  data: JsonValueSchema.optional(),
  engine: z.string().trim().min(1).max(80).optional(),
  agentLogs: z.array(MakeAgentLogSchema).max(200).optional(),
  warnings: z.array(MakeWarningSchema).max(100).optional(),
  ok: z.boolean().optional(),
  jobId: z.string().trim().min(1).max(120).optional(),
  provider: z.literal('make').optional(),
  domain: MakeDomainSchema.optional(),
  durationMs: z.number().nonnegative().finite().optional(),
  status: z.string().trim().min(1).max(80).optional(),
  completedAt: z.string().trim().min(1).max(100).optional(),
}).strict().superRefine((payload, context) => {
  const candidates = [payload.result, payload.output, payload.data].filter((value) => value !== undefined);
  if (candidates.length !== 1) {
    context.addIssue({
      code: 'custom',
      path: ['result'],
      message: 'La réponse Make doit contenir exactement un résultat.',
    });
  }
  if (payload.ok === false) {
    context.addIssue({
      code: 'custom',
      path: ['ok'],
      message: 'Le scénario Make a signalé un échec.',
    });
  }
});

export const MakeMetricsSchema = z.record(z.string(), JsonValueSchema);

const MakeFlowPositionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
}).strict();

export const MakeFlowNodeSchema = z.object({
  id: z.string().min(1).max(160),
  label: z.string().max(200).optional(),
  name: z.string().max(200).optional(),
  type: z.string().max(80).optional(),
  kind: z.string().max(80).optional(),
  position: MakeFlowPositionSchema.optional(),
  data: JsonObjectSchema.optional(),
}).strict();

export const MakeFlowEdgeSchema = z.object({
  id: z.string().min(1).max(200).optional(),
  source: z.string().min(1).max(160),
  target: z.string().min(1).max(160),
  sourceHandle: z.string().max(200).optional(),
  targetHandle: z.string().max(200).optional(),
  relation: z.string().max(200).optional(),
  type: z.string().max(80).optional(),
  label: z.string().max(200).optional(),
}).strict();

export const MakeFlowGraphSchema = z.object({
  nodes: z.array(MakeFlowNodeSchema).max(500),
  edges: z.array(MakeFlowEdgeSchema).max(1_000),
}).strict();

/** Forme métier commune ; les champs inconnus sont refusés avant affichage. */
export const MakeResultObjectSchema = z.object({
  code: z.string().max(200_000).optional(),
  sourceCode: z.string().max(200_000).optional(),
  mermaid: z.string().max(200_000).optional(),
  diagram: z.string().max(200_000).optional(),
  diagramCode: z.string().max(200_000).optional(),
  openflowkit: JsonValueSchema.optional(),
  flowkit: JsonValueSchema.optional(),
  bom: z.array(JsonValueSchema).max(1_000).optional(),
  components: z.array(JsonValueSchema).max(1_000).optional(),
  connections: z.array(JsonValueSchema).max(1_000).optional(),
  formulas: JsonValueSchema.optional(),
  formulasLatex: z.array(z.string().max(4_000)).max(100).optional(),
  metrics: MakeMetricsSchema.optional(),
  warnings: z.array(z.union([z.string(), z.record(z.string(), JsonValueSchema)])).max(100).optional(),
  graph: MakeFlowGraphSchema.optional(),
  nodes: z.array(MakeFlowNodeSchema).max(500).optional(),
  edges: z.array(MakeFlowEdgeSchema).max(1_000).optional(),
  title: z.string().max(200).optional(),
  summary: z.string().max(4_000).optional(),
  summaryFr: z.string().max(20_000).optional(),
  status: z.string().max(80).optional(),
  engine: z.string().max(80).optional(),
  parameters: JsonValueSchema.optional(),
  material: JsonValueSchema.optional(),
  artifacts: JsonValueSchema.optional(),
  cad3d: JsonValueSchema.optional(),
  mechanical: JsonValueSchema.optional(),
  electronics: JsonValueSchema.optional(),
  sysml: JsonValueSchema.optional(),
  workflow: JsonValueSchema.optional(),
}).strict();

export type MakeFlowNode = z.infer<typeof MakeFlowNodeSchema>;
export type MakeFlowEdge = z.infer<typeof MakeFlowEdgeSchema>;
export type MakeFlowGraph = z.infer<typeof MakeFlowGraphSchema>;
export type MakeResultObject = z.infer<typeof MakeResultObjectSchema>;

export const MakeResultSchema = z.union([
  MakeResultObjectSchema,
  z.string().max(200_000),
  z.array(JsonValueSchema).max(1_000),
]);
export type MakeResult = z.infer<typeof MakeResultSchema>;

export const MakeGenerationResultSchema = z.object({
  ok: z.literal(true),
  jobId: z.string().min(1),
  provider: z.literal('make'),
  domain: MakeDomainSchema,
  engine: z.string().min(1),
  result: MakeResultSchema,
  agentLogs: z.array(z.string()),
  warnings: z.array(z.string()),
  durationMs: z.number().nonnegative().finite(),
  status: z.string().trim().min(1).max(80).optional(),
  completedAt: z.string().trim().min(1).max(100).optional(),
}).strict();
export type MakeGenerationResult = z.infer<typeof MakeGenerationResultSchema>;

export const MakeHealthSchema = z.object({
  configured: z.boolean(),
  provider: z.literal('make'),
}).strict();
export type MakeHealth = z.infer<typeof MakeHealthSchema>;

export const DOMAIN_LABELS: Record<MakeDomain, string> = {
  cad3d: 'CAO 3D',
  mechanical: 'Mécanique',
  electronics: 'Électronique',
  sysml: 'SysML / Diagramme',
  workflow: 'Workflow DAG',
  multi: 'Multi-domaines',
};
