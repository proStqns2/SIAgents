import {
  ApiErrorSchema,
  EngineeringGenerationResultSchema,
  type EngineeringGenerationResult,
  type EngineeringRequest,
} from '@nexus-cad/unified-kernel';

export async function requestEngineeringBlueprint(
  input: EngineeringRequest,
): Promise<EngineeringGenerationResult> {
  let response: Response;
  try {
    response = await fetch('/api/ai/generate-engineering', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    throw new Error(`Requête AI inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  let payload: unknown;
  try {
    payload = await response.json() as unknown;
  } catch {
    throw new Error(`Réponse AI HTTP ${response.status} non JSON.`);
  }
  if (!response.ok) {
    const error = ApiErrorSchema.safeParse(payload);
    if (!error.success) throw new Error(`Erreur AI HTTP ${response.status} au format invalide.`);
    const details = error.data.error.details;
    const issues = typeof details === 'object' && details !== null && 'issues' in details && Array.isArray(details.issues)
      ? details.issues as Array<{ path?: unknown; message?: unknown; line?: unknown; column?: unknown }>
      : [];
    const locations = issues.map((issue) => {
      const path = typeof issue.path === 'string' ? issue.path : 'json';
      const message = typeof issue.message === 'string' ? issue.message : 'champ invalide';
      const line = typeof issue.line === 'number' ? `, ligne ${issue.line}` : '';
      const column = typeof issue.column === 'number' ? `, colonne ${issue.column}` : '';
      return `${path} (${message}${line}${column})`;
    }).join(' · ');
    throw new Error(`${error.data.error.code}: ${error.data.error.message}${locations ? ` — ${locations}` : ''}`);
  }
  const result = EngineeringGenerationResultSchema.safeParse(payload);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`Blueprint AI invalide${issue ? ` (${issue.path.join('.')}: ${issue.message})` : ''}.`);
  }
  return result.data;
}
