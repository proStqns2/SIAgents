import { createClient } from '@supabase/supabase-js';
import { AssetSignRequestSchema, SignedAssetSchema } from '@nexus-cad/unified-kernel';
import { SyncHttpError, toSyncErrorResponse } from './sync.js';
import { isAssetPathForProject } from './asset-path.js';

export async function signPrivateAsset(input: unknown, authorization: string | undefined): Promise<unknown> {
  const { path } = AssetSignRequestSchema.parse(input);
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new SyncHttpError(503, 'SUPABASE_NOT_CONFIGURED', 'Le stockage Supabase n’est pas configuré.');
  }
  if (!authorization?.startsWith('Bearer ')) {
    throw new SyncHttpError(401, 'AUTH_REQUIRED', 'Un jeton utilisateur Supabase est requis.');
  }
  const token = authorization.slice('Bearer '.length);
  const userClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  // Vercel's serverless type resolver may not expose inherited GoTrue methods
  // on SupabaseAuthClient. Keep the SDK call, with its public structural type.
  const auth = userClient.auth as unknown as {
    getUser(jwt: string): Promise<{
      data: { user: unknown | null };
      error: unknown;
    }>;
  };
  const { data: userData, error: userError } = await auth.getUser(token);
  if (userError || !userData.user) {
    throw new SyncHttpError(401, 'INVALID_USER_TOKEN', 'Jeton utilisateur Supabase invalide.');
  }
  // Cette lecture passe par RLS : un chemin hors du projet est masqué.
  const { data: asset, error: assetError } = await userClient
    .from('assets')
    .select('id, project_id, storage_path')
    .eq('storage_path', path)
    .maybeSingle();
  if (assetError) throw new SyncHttpError(400, 'ASSET_LOOKUP_FAILED', assetError.message);
  if (!asset) throw new SyncHttpError(404, 'ASSET_NOT_FOUND', 'Asset introuvable ou hors de vos projects.');
  // La ligne assets peut appartenir au projet A alors que son chemin pointe
  // vers un objet du projet B. Ne jamais laisser le service role franchir ce
  // contrôle : le préfixe du chemin doit être le projet autorisé par RLS.
  if (asset.storage_path !== path || !isAssetPathForProject(path, asset.project_id)) {
    throw new SyncHttpError(403, 'ASSET_PROJECT_MISMATCH', 'Le chemin de l’asset ne correspond pas à son projet.');
  }

  const serviceClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await serviceClient.storage
    .from('project-assets')
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) {
    throw new SyncHttpError(400, 'SIGNED_URL_FAILED', error?.message ?? 'Signature impossible.');
  }
  return SignedAssetSchema.parse({ url: data.signedUrl, expiresIn: 3600 });
}

export { toSyncErrorResponse };
