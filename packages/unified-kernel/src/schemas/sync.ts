import { z } from 'zod';
import { JsonValueSchema } from './json.js';

export const SyncOperationKindSchema = z.enum(['snapshot.replace', 'snapshot.rollback']);
export const SyncOperationSchema = z.object({
  operationId: z.string().uuid(),
  projectId: z.string().uuid(),
  memberId: z.string().uuid(),
  baseRevision: z.number().int().nonnegative(),
  revision: z.number().int().nonnegative(),
  kind: SyncOperationKindSchema,
  snapshot: JsonValueSchema,
  createdAt: z.string().datetime({ offset: true }),
}).strict().refine((operation) => operation.revision > operation.baseRevision, {
  message: 'La révision doit être strictement supérieure à la révision de base.',
  path: ['revision'],
});

export const SyncBatchSchema = z.object({
  projectId: z.string().uuid(),
  memberId: z.string().uuid(),
  operations: z.array(SyncOperationSchema).min(1).max(50),
}).strict();

export const SyncAckSchema = z.object({
  projectId: z.string().uuid(),
  revision: z.number().int().nonnegative(),
  acknowledged: z.array(z.string().uuid()).max(50),
}).strict();

export const AssetSignRequestSchema = z.object({
  path: z.string().regex(/^[0-9a-fA-F-]{36}\/[0-9a-fA-F-]{36}\/[^/]+$/, 'Chemin d asset invalide'),
}).strict();

export const SignedAssetSchema = z.object({
  url: z.string().url(),
  expiresIn: z.literal(3600),
}).strict();

export const PresenceSchema = z.object({
  type: z.literal('presence'),
  projectId: z.string().uuid(),
  memberId: z.string().uuid(),
  state: z.enum(['online', 'offline']),
  sentAt: z.string().datetime({ offset: true }),
}).strict();

export type SyncOperation = z.infer<typeof SyncOperationSchema>;
export type SyncBatch = z.infer<typeof SyncBatchSchema>;
export type SyncAck = z.infer<typeof SyncAckSchema>;
export type Presence = z.infer<typeof PresenceSchema>;
export type AssetSignRequest = z.infer<typeof AssetSignRequestSchema>;
export type SignedAsset = z.infer<typeof SignedAssetSchema>;
