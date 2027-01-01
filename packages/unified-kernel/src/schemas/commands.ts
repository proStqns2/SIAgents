import { z } from 'zod';

/**
 * Contrats de commande CAO. Le CLI, le viewport et les agents IA passent par
 * les mêmes noms normalisés : un LLM ne peut donc pas inventer une commande
 * hors registre.
 */
export const CommandNameSchema = z.enum([
  'LINE',
  'POLYLINE',
  'CIRCLE',
  'ARC',
  'RECT',
  'POINT',
  'TEXT',
  'MOVE',
  'COPY',
  'ROTATE',
  'SCALE',
  'MIRROR',
  'ERASE',
  'TRIM',
  'EXTEND',
  'OFFSET',
  'FILLET',
  'CHAMFER',
  'UNDO',
  'REDO',
  'LAYER',
  'PROPERTIES',
  'BLOCK',
  'INSERT',
  'PAN',
  'ZOOM',
  'REGEN',
  'SOLVE',
  'SIMULATE',
  'EXTRUDE',
  'REVOLVE',
  'SWEEP',
  'LOFT',
  'GEN3D',
  'EXPORT',
  'IMPORT',
  'AI',
  'HELP',
  'FIT',
  'CLEAR',
]);
export type CommandName = z.infer<typeof CommandNameSchema>;

export const CommandInvocationSchema = z.object({
  name: CommandNameSchema,
  /** Arguments positionnels ou nommés, validés par la commande elle-même. */
  args: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  /** Identifiant de corrélation pour les journaux d'agents. */
  correlationId: z.string().min(1).optional(),
});
export type CommandInvocation = z.infer<typeof CommandInvocationSchema>;

export const CommandStatusSchema = z.enum(['ok', 'error', 'rejected', 'deferred']);
export type CommandStatus = z.infer<typeof CommandStatusSchema>;

export const CommandResultSchema = z.object({
  status: CommandStatusSchema,
  /** Message operator-ready, jamais un empilement d'exception. */
  message: z.string(),
  /** Entités créées/modifiées par la commande (jamais de coordonnées inventées). */
  affectedIds: z.array(z.string()).default([]),
  /** Temps d'exécution déterministe en millisecondes. */
  elapsedMs: z.number().nonnegative(),
  /** Statut `deferred` = job asynchrone (génération 3D, solveur lourd). */
  jobId: z.string().optional(),
});
export type CommandResult = z.infer<typeof CommandResultSchema>;

/** Enregistrement du registre de commandes exposé à l'autocomplétion. */
export const CommandMetaSchema = z.object({
  name: CommandNameSchema,
  aliases: z.array(z.string()),
  summary: z.string(),
  usage: z.string(),
  category: z.enum(['draw', 'modify', 'annotate', 'layers', 'view', 'labs', 'ai', 'io']),
  /** `false` = fonctionnalité non connectée et exclue des suggestions. */
  available: z.boolean(),
});
export type CommandMeta = z.infer<typeof CommandMetaSchema>;
