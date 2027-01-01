import type { ArenaConfig, ArenaRuntimeOptions } from './config.js';
import { AiHttpError } from './errors.js';
import type { ChatMessage } from './prompt.js';

export interface ArenaChatResult {
  content: string;
  model: string | null;
}

export interface ArenaRequestOptions extends ArenaRuntimeOptions {
  timeoutMs?: number;
  /** Les appels blueprint restent en JSON ; le chat Doom demande du texte brut. */
  responseFormat?: 'json' | 'text';
}

function headers(config: ArenaConfig): Record<string, string> {
  return {
    Accept: 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new AiHttpError(504, 'ARENA_TIMEOUT', 'Le service Arena AI a dépassé le timeout.');
    }
    if (error instanceof AiHttpError) throw error;
    const detail = error instanceof Error ? error.message : 'erreur réseau';
    throw new AiHttpError(502, 'ARENA_NETWORK_ERROR', `Impossible de joindre Arena AI : ${detail}`);
  } finally {
    clearTimeout(timeout);
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new AiHttpError(502, 'ARENA_INVALID_RESPONSE', 'La réponse Arena AI n’est pas du JSON valide.');
  }
}

function assertUpstreamOk(response: Response): void {
  if (response.ok) return;
  if (response.status === 401) {
    throw new AiHttpError(401, 'ARENA_UNAUTHORIZED', 'La clé Arena AI est invalide ou non autorisée.');
  }
  if (response.status === 429) {
    throw new AiHttpError(429, 'ARENA_RATE_LIMIT', 'Le quota ou le rate limit Arena AI est atteint.');
  }
  if (response.status === 408 || response.status === 504) {
    throw new AiHttpError(504, 'ARENA_TIMEOUT', 'Le service Arena AI a expiré.');
  }
  if (response.status === 400 || response.status === 422) {
    throw new AiHttpError(422, 'ARENA_BAD_REQUEST', 'La requête Arena AI a été refusée par le fournisseur.');
  }
  throw new AiHttpError(502, 'ARENA_UPSTREAM_ERROR', `Arena AI a répondu avec le statut HTTP ${response.status}.`);
}

export async function listArenaModels(
  config: ArenaConfig,
  options: ArenaRequestOptions = {},
): Promise<string[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchWithTimeout(
    `${config.baseUrl}/models`,
    { method: 'GET', headers: headers(config) },
    Math.min(options.timeoutMs ?? 5_000, 25_000),
    fetchImpl,
  );
  assertUpstreamOk(response);
  const payload = await readJson(response);
  if (typeof payload !== 'object' || payload === null || !('data' in payload) || !Array.isArray(payload.data)) {
    throw new AiHttpError(502, 'ARENA_INVALID_RESPONSE', 'La liste des modèles Arena AI est invalide.');
  }
  const models = payload.data.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null || !('id' in entry)) return [];
    return typeof entry.id === 'string' && entry.id.length > 0 ? [entry.id] : [];
  });
  if (models.length === 0) {
    throw new AiHttpError(503, 'ARENA_MODEL_UNAVAILABLE', 'Aucun modèle exploitable n’a été découvert.');
  }
  return models;
}

export async function resolveArenaModel(
  config: ArenaConfig,
  options: ArenaRequestOptions = {},
): Promise<string> {
  if (config.model !== 'auto') return config.model;
  const models = await listArenaModels(config, options);
  const model = models[0];
  if (!model) {
    throw new AiHttpError(503, 'ARENA_MODEL_UNAVAILABLE', 'Aucun modèle Arena AI n’est disponible.');
  }
  return model;
}

export async function requestArenaChat(
  config: ArenaConfig,
  messages: ChatMessage[],
  model: string,
  options: ArenaRequestOptions = {},
): Promise<ArenaChatResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchWithTimeout(
    `${config.baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: headers(config),
      body: JSON.stringify({
        model,
        messages,
        ...(options.responseFormat === 'text'
          ? { temperature: 0.2 }
          : { response_format: { type: 'json_object' }, temperature: 0.15 }),
      }),
    },
    Math.min(options.timeoutMs ?? 10_000, 25_000),
    fetchImpl,
  );
  assertUpstreamOk(response);
  const payload = await readJson(response);
  if (typeof payload !== 'object' || payload === null || !('choices' in payload) || !Array.isArray(payload.choices)) {
    throw new AiHttpError(502, 'ARENA_INVALID_RESPONSE', 'La réponse de chat Arena AI est invalide.');
  }
  const firstChoice: unknown = payload.choices[0];
  if (typeof firstChoice !== 'object' || firstChoice === null || !('message' in firstChoice)) {
    throw new AiHttpError(502, 'ARENA_INVALID_RESPONSE', 'Le choix de chat Arena AI est invalide.');
  }
  const message: unknown = firstChoice.message;
  if (typeof message !== 'object' || message === null || !('content' in message) || typeof message.content !== 'string') {
    throw new AiHttpError(502, 'ARENA_INVALID_RESPONSE', 'Le contenu du message Arena AI doit être une chaîne JSON.');
  }
  const responseModel = 'model' in payload && typeof payload.model === 'string' ? payload.model : null;
  return { content: message.content, model: responseModel };
}
