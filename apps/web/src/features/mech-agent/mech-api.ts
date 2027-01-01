import {
  MechErrorSchema,
  MechGenerationResponseSchema,
  MechGenerationResultSchema,
  type MechGenerationResult,
  type MechRequest,
} from '@nexus-cad/unified-kernel';

function errorMessage(payload: unknown, status: number): string {
  const parsed = MechErrorSchema.safeParse(payload);
  if (parsed.success) return `${parsed.data.error.code}: ${parsed.data.error.message}`;
  return `MechAgent HTTP ${status} au format invalide.`;
}

/** Relative URL only: no provider key or secret URL enters the client bundle. */
export async function requestMechGeneration(input: MechRequest): Promise<MechGenerationResult> {
  let response: Response;
  try {
    response = await fetch('/api/mech-agent/generate', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    throw new Error(`Service MechAgent inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(payload, response.status));
  const direct = MechGenerationResultSchema.safeParse(payload);
  if (direct.success) return direct.data;
  const envelope = MechGenerationResponseSchema.safeParse(payload);
  if (envelope.success) return envelope.data.result;
  const issue = direct.error.issues[0];
  throw new Error(`Réponse MechAgent invalide${issue ? ` (${issue.path.join('.')}: ${issue.message})` : '.'}`);
}
