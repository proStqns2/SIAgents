import {
  ApiErrorSchema,
  MechanicsAskResponseSchema,
  type MechanicsAskRequest,
  type MechanicsAskResponse,
} from '@nexus-cad/unified-kernel';

export async function requestMechanicsAsk(input: MechanicsAskRequest): Promise<MechanicsAskResponse> {
  let response: Response;
  try {
    response = await fetch('/api/mechanics/ask', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    throw new Error(`Route mécanique IA inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  let payload: unknown;
  try {
    payload = await response.json() as unknown;
  } catch {
    throw new Error(`Réponse mécanique IA HTTP ${response.status} non JSON.`);
  }
  if (!response.ok) {
    const error = ApiErrorSchema.safeParse(payload);
    if (!error.success) throw new Error(`Erreur mécanique IA HTTP ${response.status}.`);
    throw new Error(`${error.data.error.code}: ${error.data.error.message}`);
  }
  const parsed = MechanicsAskResponseSchema.safeParse(payload);
  if (!parsed.success) throw new Error('Réponse du copilote mécanique invalide (contrat Zod).');
  return parsed.data;
}
