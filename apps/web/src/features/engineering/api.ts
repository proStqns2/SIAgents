import {
  ApiErrorSchema,
  ArenaHealthSchema,
  EngineeringArtifactResultSchema,
  EngineeringGenerationResultSchema,
  MakeGenerationResultSchema,
  MakeHealthSchema,
  makeValidationIssues,
  JobAcceptedSchema,
  JobStatusResponseSchema,
  type ArenaHealth,
  type JobAccepted,
  type JobRequest,
  type JobStatusResponse,
  type EngineeringArtifactFormat,
  type EngineeringArtifactResult,
  type EngineeringBlueprint,
  type EngineeringGenerationResult,
  type EngineeringRequest,
  type MakeGenerationResult,
  type MakeHealth,
  type MakeRequest,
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

export interface EngineeringArtifactRequestInput {
  blueprint: EngineeringBlueprint;
  formats?: EngineeringArtifactFormat[];
  parameterValues?: Record<string, number>;
}

/** Demande les exports uniquement après la confirmation HITL de l’utilisateur. */
export async function requestEngineeringArtifacts(
  input: EngineeringArtifactRequestInput,
): Promise<EngineeringArtifactResult> {
  let response: Response;
  try {
    response = await fetch('/api/engineering/artifacts', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, hitlConfirmed: true }),
    });
  } catch (error) {
    throw new Error(`Service d’artefacts inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  let payload: unknown;
  try {
    payload = await response.json() as unknown;
  } catch {
    throw new Error(`Réponse artefacts HTTP ${response.status} non JSON.`);
  }
  if (!response.ok) {
    const error = ApiErrorSchema.safeParse(payload);
    if (!error.success) throw new Error(`Erreur artefacts HTTP ${response.status} au format invalide.`);
    throw new Error(`${error.data.error.code}: ${error.data.error.message}`);
  }
  const result = EngineeringArtifactResultSchema.safeParse(payload);
  if (!result.success) throw new Error('Réponse du service d’artefacts invalide.');
  return result.data;
}

export async function createGenerationJob(input: JobRequest): Promise<JobAccepted> {
  let response: Response;
  try {
    response = await fetch('/api/jobs/generate', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    throw new Error(`Service de jobs inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  const payload = await response.json().catch(() => null) as unknown;
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('Les jobs CAD sont disponibles sur le service Fastify local. Les handlers Vercel /api/jobs* ne sont pas configurés.');
    }
    const error = ApiErrorSchema.safeParse(payload);
    throw new Error(error.success ? `${error.data.error.code}: ${error.data.error.message}` : `Erreur job HTTP ${response.status}.`);
  }
  const accepted = JobAcceptedSchema.safeParse(payload);
  if (!accepted.success) throw new Error('Réponse de création de job invalide.');
  return accepted.data;
}

export function subscribeGenerationJob(
  accepted: JobAccepted,
  onStatus: (status: JobStatusResponse) => void,
  onError: (error: Error) => void,
): () => void {
  if (typeof EventSource === 'undefined') {
    onError(new Error('EventSource n’est pas disponible dans ce navigateur.'));
    return () => undefined;
  }
  const source = new EventSource(accepted.streamUrl);
  let closed = false;
  const receive = (event: MessageEvent): void => {
    if (closed) return;
    try {
      const parsed = JobStatusResponseSchema.safeParse(JSON.parse(String(event.data)) as unknown);
      if (!parsed.success) throw new Error('Événement SSE de job invalide.');
      onStatus(parsed.data);
      if (parsed.data.status === 'succeeded' || parsed.data.status === 'failed') {
        closed = true;
        source.close();
      }
    } catch (error) {
      closed = true;
      source.close();
      onError(error instanceof Error ? error : new Error('Flux SSE invalide.'));
    }
  };
  source.addEventListener('status', receive);
  source.addEventListener('result', receive);
  source.onerror = () => {
    if (closed) return;
    closed = true;
    source.close();
    onError(new Error('Le flux SSE du job a été interrompu. Interrogez GET /api/jobs/:id pour connaître son état.'));
  };
  return () => { closed = true; source.close(); };
}

function makeErrorMessage(payload: unknown, status: number): string {
  const apiError = typeof payload === 'object' && payload !== null
    ? ApiErrorSchema.safeParse(payload)
    : null;
  let message: string;
  if (typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string') {
    message = payload.error;
  } else if (apiError?.success) {
    message = `${apiError.data.error.code}: ${apiError.data.error.message}`;
  } else {
    message = `Erreur Make HTTP ${status} au format invalide.`;
  }
  let details: unknown;
  if (typeof payload === 'object' && payload !== null && 'details' in payload) details = payload.details;
  else if (apiError?.success) details = apiError.data.error.details;
  if (typeof details !== 'object' || details === null || !('issues' in details) || !Array.isArray(details.issues)) return message;
  const locations = details.issues.map((issue: unknown) => {
    if (typeof issue !== 'object' || issue === null) return null;
    const entry = issue as { path?: unknown; message?: unknown };
    const path = typeof entry.path === 'string' ? entry.path : 'racine';
    const issueMessage = typeof entry.message === 'string' ? entry.message : 'champ invalide';
    return `${path}: ${issueMessage}`;
  }).filter((entry): entry is string => entry !== null).join(' · ');
  return locations && !message.includes(locations) ? `${message} — ${locations}` : message;
}

/** Appel relative : l’URL du webhook reste exclusivement dans le serveur. */
export async function requestMakeGeneration(input: MakeRequest): Promise<MakeGenerationResult> {
  let response: Response;
  try {
    response = await fetch('/api/ai/make/generate', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    throw new Error(`Requête Make inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  let payload: unknown;
  try {
    payload = await response.json() as unknown;
  } catch {
    throw new Error(`Réponse Make HTTP ${response.status} non JSON.`);
  }
  if (!response.ok) throw new Error(makeErrorMessage(payload, response.status));
  const result = MakeGenerationResultSchema.safeParse(payload);
  if (!result.success) {
    const locations = makeValidationIssues(result.error)
      .map((issue) => `${issue.path}: ${issue.message}`)
      .join(' · ');
    throw new Error(`Réponse Make invalide${locations ? ` — ${locations}` : '.'}`);
  }
  return result.data;
}

export async function requestMakeHealth(): Promise<MakeHealth> {
  let response: Response;
  try {
    response = await fetch('/api/ai/make/health', { headers: { Accept: 'application/json' } });
  } catch (error) {
    throw new Error(`Contrôle Make inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(makeErrorMessage(payload, response.status));
  const parsed = MakeHealthSchema.safeParse(payload);
  if (!parsed.success) throw new Error('Réponse du contrôle Make invalide.');
  return parsed.data;
}

export async function requestArenaHealth(): Promise<ArenaHealth> {
  let response: Response;
  try {
    response = await fetch('/api/ai/health', { headers: { Accept: 'application/json' } });
  } catch (error) {
    throw new Error(`Contrôle Arena inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
  }
  if (!response.ok) throw new Error(`Contrôle Arena HTTP ${response.status}.`);
  const parsed = ArenaHealthSchema.safeParse(await response.json() as unknown);
  if (!parsed.success) throw new Error('Réponse du contrôle Arena invalide.');
  return parsed.data;
}
