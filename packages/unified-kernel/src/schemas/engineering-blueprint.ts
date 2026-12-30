import { z } from 'zod';

const FiniteNumberSchema = z.number().finite();
const Vec3TupleSchema = z.tuple([FiniteNumberSchema, FiniteNumberSchema, FiniteNumberSchema]);
const JsonScalarSchema = z.union([z.string(), FiniteNumberSchema, z.boolean(), z.null()]);
const JsonObjectSchema = z.record(z.string(), JsonScalarSchema);

export const BlueprintDomainSchema = z.enum(['cad3d', 'mechanical', 'electronics', 'multi']);
export type BlueprintDomain = z.infer<typeof BlueprintDomainSchema>;
export const AiProviderSchema = z.enum(['arena', 'huggingface']);
export type AiProvider = z.infer<typeof AiProviderSchema>;
export const EngineeringChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(20_000),
}).strict();

export const BlueprintParameterSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
  label: z.string().min(1).max(64),
  default: z.number().finite(),
  min: FiniteNumberSchema.optional(),
  max: FiniteNumberSchema.optional(),
  unit: z.string().min(1).max(16).optional(),
}).strict().refine(
  (parameter) => parameter.min === undefined || parameter.max === undefined || parameter.min <= parameter.max,
  { message: 'min doit être inférieur ou égal à max' },
);

export const CadMaterialSchema = z.object({
  albedo: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  metalness: z.number().min(0).max(1),
  roughness: z.number().min(0).max(1),
  density: z.number().nonnegative().finite(),
  youngModulus: z.number().nonnegative().finite().optional(),
}).strict();

export const CadBlueprintSchema = z.object({
  codeLang: z.literal('jscad'),
  sourceCode: z.string().min(1).max(200_000),
  parameters: z.array(BlueprintParameterSchema).max(64),
  material: CadMaterialSchema,
}).strict();

export const MechanicalLinkTypeSchema = z.enum([
  'pivot',
  'glissiere',
  'pivot_glissant',
  'helicoidale',
  'rotule',
  'appui_plan',
  'lineaire_annulaire',
  'lineaire_rectiligne',
  'ponctuelle',
  'encastrement',
]);

export const MechanicalSolidSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(128),
  cad3dRef: z.string().min(1).max(128).optional(),
  equivalenceClassId: z.string().min(1).max(64),
}).strict();

export const MechanicalEquivalenceClassSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(64),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  isGround: z.boolean(),
}).strict();

export const MechanicalLinkSchema = z.object({
  id: z.string().min(1).max(64),
  type: MechanicalLinkTypeSchema,
  point: Vec3TupleSchema,
  axis: Vec3TupleSchema.optional(),
  solidA: z.string().min(1).max(64),
  solidB: z.string().min(1).max(64),
  dof: z.number().int().min(0).max(5),
  pitch: z.number().finite().optional(),
}).strict();

export const MechanicalBlueprintSchema = z.object({
  frame: z.object({
    origin: Vec3TupleSchema,
    xAxis: Vec3TupleSchema,
    yAxis: Vec3TupleSchema,
    zAxis: Vec3TupleSchema,
  }).strict(),
  equivalenceClasses: z.array(MechanicalEquivalenceClassSchema).min(1),
  solids: z.array(MechanicalSolidSchema).min(1),
  links: z.array(MechanicalLinkSchema),
}).strict().superRefine((blueprint, context) => {
  const solidIds = new Set(blueprint.solids.map((solid) => solid.id));
  const classIds = new Set(blueprint.equivalenceClasses.map((classItem) => classItem.id));
  if (classIds.size !== blueprint.equivalenceClasses.length) {
    context.addIssue({
      code: 'custom',
      path: ['equivalenceClasses'],
      message: 'Les identifiants de classes d’équivalence doivent être uniques',
    });
  }
  for (const [index, solid] of blueprint.solids.entries()) {
    if (!classIds.has(solid.equivalenceClassId)) {
      context.addIssue({
        code: 'custom',
        path: ['solids', index, 'equivalenceClassId'],
        message: 'La classe d’équivalence du solide est introuvable',
      });
    }
  }
  const solidIdList = blueprint.solids.map((solid) => solid.id);
  if (new Set(solidIdList).size !== solidIdList.length) {
    context.addIssue({
      code: 'custom',
      path: ['solids'],
      message: 'Les identifiants de solides doivent être uniques',
    });
  }
  const linkIds = new Set<string>();
  for (const [index, link] of blueprint.links.entries()) {
    if (linkIds.has(link.id)) {
      context.addIssue({
        code: 'custom',
        path: ['links', index, 'id'],
        message: 'Les identifiants de liaisons doivent être uniques',
      });
    }
    linkIds.add(link.id);
    if (!solidIds.has(link.solidA) || !solidIds.has(link.solidB)) {
      context.addIssue({
        code: 'custom',
        path: ['links', index],
        message: 'solidA et solidB doivent référencer des solides déclarés',
      });
    }
    if (link.type !== 'encastrement' && !link.axis) {
      context.addIssue({
        code: 'custom',
        path: ['links', index, 'axis'],
        message: 'axis est requis pour cette liaison',
      });
    }
    if (link.type === 'helicoidale' && (link.pitch === undefined || link.pitch === 0)) {
      context.addIssue({
        code: 'custom',
        path: ['links', index, 'pitch'],
        message: 'Une hélicoïdale requiert un pas non nul',
      });
    }
  }
});

export const ElectronicsComponentSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(['R', 'L', 'C', 'V_DC', 'V_AC', 'I_DC', 'D', 'OPAMP', 'SWITCH', 'PROBE', 'GND']),
  nodeA: z.string().min(1).max(64),
  nodeB: z.string().min(1).max(64),
  value: z.number().finite().optional(),
  valueImaginary: z.number().finite().optional(),
  unit: z.string().min(1).max(16).optional(),
  parameters: JsonObjectSchema.optional(),
}).strict();

export const ElectronicsProbeSchema = z.object({
  id: z.string().min(1).max(64),
  nodeA: z.string().min(1).max(64),
  nodeB: z.string().min(1).max(64),
  kind: z.enum(['voltage', 'current']),
  componentId: z.string().min(1).max(64).optional(),
}).strict();

export const ElectronicsBlueprintSchema = z.object({
  nodes: z.array(z.object({ id: z.string().min(1).max(64) }).strict()).min(1),
  components: z.array(ElectronicsComponentSchema),
  probes: z.array(ElectronicsProbeSchema),
  analysisType: z.enum(['dc', 'ac', 'transient']),
}).strict().superRefine((blueprint, context) => {
  const nodeIds = new Set(blueprint.nodes.map((node) => node.id));
  if (nodeIds.size !== blueprint.nodes.length) {
    context.addIssue({
      code: 'custom',
      path: ['nodes'],
      message: 'Les identifiants de nœuds doivent être uniques',
    });
  }
  if (!nodeIds.has('0')) {
    context.addIssue({
      code: 'custom',
      path: ['nodes'],
      message: 'Le nœud de masse "0" est obligatoire',
    });
  }
  const componentIds = new Set<string>();
  for (const [index, component] of blueprint.components.entries()) {
    if (componentIds.has(component.id)) {
      context.addIssue({
        code: 'custom',
        path: ['components', index, 'id'],
        message: 'Les identifiants de composants doivent être uniques',
      });
    }
    componentIds.add(component.id);
    for (const terminal of [component.nodeA, component.nodeB]) {
      if (!nodeIds.has(terminal)) {
        context.addIssue({
          code: 'custom',
          path: ['components', index],
          message: `Le nœud ${terminal} n’est pas déclaré`,
        });
      }
    }
    if (component.kind === 'GND' && component.nodeA !== '0' && component.nodeB !== '0') {
      context.addIssue({
        code: 'custom',
        path: ['components', index],
        message: 'Un composant GND doit être connecté au nœud "0"',
      });
    }
    if (['R', 'L', 'C'].includes(component.kind) && component.value === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['components', index, 'value'],
        message: `${component.kind} requiert une valeur numérique`,
      });
    }
  }
  for (const [index, probe] of blueprint.probes.entries()) {
    if (!nodeIds.has(probe.nodeA) || !nodeIds.has(probe.nodeB)) {
      context.addIssue({
        code: 'custom',
        path: ['probes', index],
        message: 'Les nœuds de la sonde doivent être déclarés',
      });
    }
    if (probe.componentId && !componentIds.has(probe.componentId)) {
      context.addIssue({
        code: 'custom',
        path: ['probes', index, 'componentId'],
        message: 'Le composant de la sonde courant est introuvable',
      });
    }
    if (probe.kind === 'current' && !probe.componentId) {
      context.addIssue({
        code: 'custom',
        path: ['probes', index, 'componentId'],
        message: 'Une sonde de courant requiert componentId',
      });
    }
  }
});

export const EngineeringBlueprintSchema = z.object({
  schemaVersion: z.literal('nexus.engineering-blueprint/v1'),
  domain: BlueprintDomainSchema,
  title: z.string().min(1).max(160),
  units: z.enum(['mm', 'SI']),
  assumptions: z.array(z.string().min(1).max(500)).max(32),
  cad3d: CadBlueprintSchema.optional(),
  mechanical: MechanicalBlueprintSchema.optional(),
  electronics: ElectronicsBlueprintSchema.optional(),
}).strict().superRefine((blueprint, context) => {
  if (blueprint.domain === 'multi') {
    if (!blueprint.cad3d && !blueprint.mechanical && !blueprint.electronics) {
      context.addIssue({
        code: 'custom',
        path: ['domain'],
        message: 'Un blueprint multi doit contenir au moins une section',
      });
    }
    return;
  }
  const requiredSection = blueprint.domain;
  if (!blueprint[requiredSection]) {
    context.addIssue({
      code: 'custom',
      path: [requiredSection],
      message: `La section ${requiredSection} est obligatoire pour le domaine ${requiredSection}`,
    });
  }
  for (const section of ['cad3d', 'mechanical', 'electronics'] as const) {
    if (section !== requiredSection && blueprint[section]) {
      context.addIssue({
        code: 'custom',
        path: [section],
        message: `La section ${section} ne correspond pas au domaine ${requiredSection}`,
      });
    }
  }
});

export const EngineeringRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(20_000),
  domain: BlueprintDomainSchema,
  provider: AiProviderSchema.optional(),
  history: z.array(EngineeringChatMessageSchema).max(40).optional(),
  imageBase64: z.string().min(1).max(2_000_000)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Base64 pur attendu')
    .optional(),
  imageMimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
  previousJson: z.string().max(1_000_000).optional(),
  repairError: z.string().max(8_000).optional(),
}).strict().superRefine((request, context) => {
  if ((request.imageBase64 === undefined) !== (request.imageMimeType === undefined)) {
    context.addIssue({
      code: 'custom',
      path: ['imageMimeType'],
      message: 'imageBase64 et imageMimeType doivent être fournis ensemble',
    });
  }
  if (request.imageBase64 && request.imageBase64.length % 4 !== 0) {
    context.addIssue({
      code: 'custom',
      path: ['imageBase64'],
      message: 'La chaîne Base64 doit avoir une longueur multiple de 4',
    });
  }
});

export const EngineeringGenerationResultSchema = z.object({
  modelUsed: z.string().min(1),
  latencyMs: z.number().nonnegative().finite(),
  blueprint: EngineeringBlueprintSchema,
  attempts: z.number().int().min(1).max(4).optional(),
}).strict();

export const ArenaHealthSchema = z.object({
  configured: z.boolean(),
  reachable: z.boolean(),
  latencyMs: z.number().nonnegative().finite().nullable(),
  model: z.string().min(1).nullable(),
  error: z.string().min(1).optional(),
}).strict();

export const HuggingFaceHealthSchema = z.object({
  configured: z.boolean(),
  reachable: z.boolean(),
  latencyMs: z.number().nonnegative().finite().nullable(),
  model: z.string().min(1).nullable(),
  /** Capacités réellement exposées par l’adaptateur serveur. */
  capabilities: z.array(z.literal('blueprint-chat')),
  error: z.string().min(1).optional(),
}).strict();

export type EngineeringChatMessage = z.infer<typeof EngineeringChatMessageSchema>;
export type EngineeringBlueprint = z.infer<typeof EngineeringBlueprintSchema>;
export type CadBlueprint = z.infer<typeof CadBlueprintSchema>;
export type MechanicalBlueprint = z.infer<typeof MechanicalBlueprintSchema>;
export type MechanicalLink = z.infer<typeof MechanicalLinkSchema>;
export type MechanicalSolid = z.infer<typeof MechanicalSolidSchema>;
export type ElectronicsBlueprint = z.infer<typeof ElectronicsBlueprintSchema>;
export type ElectronicsComponent = z.infer<typeof ElectronicsComponentSchema>;
export type ElectronicsProbe = z.infer<typeof ElectronicsProbeSchema>;
export type EngineeringRequest = z.infer<typeof EngineeringRequestSchema>;
export type EngineeringGenerationResult = z.infer<typeof EngineeringGenerationResultSchema>;
export type ArenaHealth = z.infer<typeof ArenaHealthSchema>;
export type HuggingFaceHealth = z.infer<typeof HuggingFaceHealthSchema>;
