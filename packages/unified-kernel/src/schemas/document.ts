import { z } from 'zod';
import { LayerSchema } from './layer.js';
import { EntitySchema } from './primitives.js';
import { EngineeringBlueprintSchema } from './engineering-blueprint.js';

export const BlockSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(64),
  /** Point de base du bloc dans le repère du document. */
  basePoint: z.object({ x: z.number().finite(), y: z.number().finite() }),
  /** Entités internes, stockées dans le repère local du bloc. */
  entityIds: z.array(z.string().min(1)),
  /** Compteur d'instances insérées dans le document. */
  referenceCount: z.number().int().nonnegative(),
  previewColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export const ProjectPrecisionSchema = z.union([
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(6),
]);
export const ProjectModeSchema = z.enum(['student', 'engineer']);
export const ProjectThemeSchema = z.enum(['dark', 'blueprint']);

export const ProjectMetaSchema = z.object({
  name: z.string().min(1).max(128),
  precision: ProjectPrecisionSchema,
  mode: ProjectModeSchema,
  theme: ProjectThemeSchema,
});

export const SnapshotEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(128),
  revision: z.number().int().nonnegative(),
  createdAt: z.string().datetime({ offset: true }),
});

/**
 * Contrat canonique du projet. Les coordonnées et les entités sont validées
 * avant toute mutation ; les snapshots nommés ne sont pas des exemples figés.
 */
export const ProjectSnapshotSchema = z.object({
  id: z.string().min(1),
  meta: ProjectMetaSchema,
  units: z.enum(['mm', 'cm', 'm', 'inch']),
  layers: z.array(LayerSchema),
  entities: z.array(EntitySchema),
  blocks: z.array(BlockSchema),
  activeLayerId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  snapshots: z.array(SnapshotEntrySchema),
  /** Blueprint ingénierie accepté par HITL, persisté avec le document. */
  engineeringBlueprint: EngineeringBlueprintSchema.optional(),
});

/** Alias de compatibilité de type, pas une seconde définition de schéma. */
export const CadDocumentSchema = ProjectSnapshotSchema;

export type Block = z.infer<typeof BlockSchema>;
export type ProjectMeta = z.infer<typeof ProjectMetaSchema>;
export type SnapshotEntry = z.infer<typeof SnapshotEntrySchema>;
export type ProjectSnapshot = z.infer<typeof ProjectSnapshotSchema>;
export type CadDocument = ProjectSnapshot;

/** Instantané immuable utilisé par la pile undo/redo. */
export type DocumentSnapshot = CadDocument;
