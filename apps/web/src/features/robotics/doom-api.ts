import {
  ApiErrorSchema,
  DoomAskResponseSchema,
  DoomHealthSchema,
  type DoomAskRequest,
  type DoomAskResponse,
  type DoomHealth,
} from '@nexus-cad/unified-kernel';

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json() as unknown;
  } catch {
    throw new Error(`Réponse Doom Solutions HTTP ${response.status} non JSON.`);
  }
}

function throwApiError(payload: unknown, status: number): never {
  const parsed = ApiErrorSchema.safeParse(payload);
  if (!parsed.success) throw new Error(`Erreur Doom Solutions HTTP ${status} au format invalide.`);
  throw new Error(`${parsed.data.error.code}: ${parsed.data.error.message}`);
}

export async function requestDoomAsk(input: DoomAskRequest): Promise<DoomAskResponse> {
  let response: Response;
  try {
    response = await fetch('/api/doom/ask', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    throw new Error(`Route Doom Solutions inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  const payload = await readJson(response);
  if (!response.ok) throwApiError(payload, response.status);
  const parsed = DoomAskResponseSchema.safeParse(payload);
  if (!parsed.success) throw new Error('Réponse Doom Solutions invalide (contrat Zod).');
  return parsed.data;
}

export async function requestDoomHealth(probe = false): Promise<DoomHealth> {
  let response: Response;
  try {
    response = await fetch(`/api/doom/health${probe ? '?probe=true' : ''}`, {
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    throw new Error(`Contrôle Doom Solutions inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  const payload = await readJson(response);
  if (!response.ok) throwApiError(payload, response.status);
  const parsed = DoomHealthSchema.safeParse(payload);
  if (!parsed.success) throw new Error('Statuts des fournisseurs Doom Solutions invalides.');
  return parsed.data;
}
