import {
  CadamGenerationResponseSchema,
  MechErrorSchema,
  type MechGenerationResult,
  type MechRequest,
} from '@nexus-cad/unified-kernel';
import { parseCadamParameters } from './cadam-parameters';

function errorMessage(payload: unknown, status: number): string {
  const parsed = MechErrorSchema.safeParse(payload);
  if (parsed.success) return `${parsed.data.error.code}: ${parsed.data.error.message}`;
  return `CADAM HTTP ${status} au format invalide.`;
}

/**
 * Browser adapter for CADAM's build_parametric_model artifact. The existing
 * MechAgent workspace remains the rendering/export pipeline; this function
 * only translates the CADAM wire contract into its validated proposal shape.
 */
export async function requestCadamGeneration(input: MechRequest): Promise<MechGenerationResult> {
  let response: Response;
  try {
    response = await fetch('/api/cadam/generate', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    throw new Error(`Service CADAM inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(payload, response.status));
  const parsed = CadamGenerationResponseSchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Réponse CADAM invalide${issue ? ` (${issue.path.join('.')}: ${issue.message})` : '.'}`);
  }
  const { artifact, message, providerUsed, modelUsed } = parsed.data;
  return {
    scadCode: artifact.code,
    title: artifact.title,
    summaryFr: message,
    parameters: parseCadamParameters(artifact.code),
    warnings: [],
    providerUsed,
    modelUsed,
  };
}
