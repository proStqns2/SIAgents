import { createClient } from '@supabase/supabase-js';
import { SyncAckSchema, SyncBatchSchema } from '@nexus-cad/unified-kernel';

export interface SyncErrorBody {
  error: { code: string; message: string };
}

export class SyncHttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'SyncHttpError';
    this.status = status;
    this.code = code;
  }
}

export async function syncOperations(input: unknown, authorization: string | undefined): Promise<unknown> {
  const batch = SyncBatchSchema.parse(input);
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new SyncHttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Supabase n’est pas configuré sur ce serveur.');
  }
  if (!authorization?.startsWith('Bearer ')) {
    throw new SyncHttpError(401, 'AUTH_REQUIRED', 'Un jeton utilisateur Supabase est requis.');
  }
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error } = await client.rpc('sync_operations', {
    p_project_id: batch.projectId,
    p_member_id: batch.memberId,
    p_operations: batch.operations,
  });
  if (error) {
    if (error.code === '42501') throw new SyncHttpError(403, 'RLS_DENIED', 'Membership Supabase refusée.');
    if (error.code === 'P0001' || error.code === '22023' || error.code === '23505') {
      throw new SyncHttpError(409, 'VERSION_CONFLICT', error.message);
    }
    throw new SyncHttpError(400, 'SUPABASE_RPC_ERROR', error.message);
  }
  return SyncAckSchema.parse(data);
}

export function toSyncErrorResponse(error: unknown): { status: number; body: SyncErrorBody } {
  if (error instanceof SyncHttpError) {
    return { status: error.status, body: { error: { code: error.code, message: error.message } } };
  }
  if (error instanceof Error && error.name === 'ZodError') {
    return { status: 400, body: { error: { code: 'INVALID_SYNC_BATCH', message: error.message } } };
  }
  return {
    status: 500,
    body: { error: { code: 'SYNC_INTERNAL_ERROR', message: error instanceof Error ? error.message : 'Erreur interne de synchronisation' } },
  };
}
