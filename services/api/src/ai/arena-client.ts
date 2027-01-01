import { normalizeArenaModel, type ArenaConfig, type ArenaRuntimeOptions } from './config.js';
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
  /** Bornes d’output propres à chaque agent ; 8 000 reste le défaut historique. */
  maxOutputTokens?: number;
  /** MechAgent preserve les statuts 400/422/503 de l’amont pour son contrat d’erreurs. */
  preserveUpstreamStatus?: boolean;
}

const DEFAULT_ARENA_MAX_OUTPUT_TOKENS = 8_000;

function headers(config: ArenaConfig): Record<string, string> {
  return {
    Accept: 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
  };
}

function arenaTimeout(): AiHttpError {
  return new AiHttpError(504, 'ARENA_TIMEOUT', 'Le service Arena AI a dépassé le timeout.');
}

function assertUpstreamOk(response: Response, preserveUpstreamStatus = false): void {
  if (response.ok) return;
  if (preserveUpstreamStatus && (response.status === 400 || response.status === 422 || response.status === 503)) {
    const code = response.status === 503 ? 'ARENA_UPSTREAM_ERROR' : 'ARENA_BAD_REQUEST';
    throw new AiHttpError(response.status, code, `Arena AI a répondu avec le statut HTTP ${response.status}.`);
  }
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

/**
 * Exécute la requête et la lecture du corps dans le même délai. Auparavant,
 * le timer était annulé dès les en-têtes reçus : un corps bloqué pouvait donc
 * dépasser le délai global sans produire ARENA_TIMEOUT.
 */
async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch,
  preserveUpstreamStatus = false,
): Promise<unknown> {
  const controller = new AbortController();
  const delay = Number.isFinite(timeoutMs) ? Math.max(1, timeoutMs) : 10_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(arenaTimeout());
    }, delay);
  });
  try {
    const response = await Promise.race([
      fetchImpl(url, { ...init, signal: controller.signal }),
      timeout,
    ]);
    assertUpstreamOk(response, preserveUpstreamStatus);
    try {
      return await Promise.race([response.json() as Promise<unknown>, timeout]);
    } catch (error) {
      if (error instanceof AiHttpError) throw error;
      if (controller.signal.aborted) throw arenaTimeout();
      throw new AiHttpError(502, 'ARENA_INVALID_RESPONSE', 'La réponse Arena AI n’est pas du JSON valide.');
    }
  } catch (error) {
    if (error instanceof AiHttpError) throw error;
    if (controller.signal.aborted) throw arenaTimeout();
    const detail = error instanceof Error ? error.message : 'erreur réseau';
    throw new AiHttpError(502, 'ARENA_NETWORK_ERROR', `Impossible de joindre Arena AI : ${detail}`);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function listArenaModels(
  config: ArenaConfig,
  options: ArenaRequestOptions = {},
): Promise<string[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const payload = await fetchJsonWithTimeout(
    `${config.baseUrl}/models`,
    { method: 'GET', headers: headers(config) },
    Math.min(options.timeoutMs ?? 5_000, 25_000),
    fetchImpl,
  );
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
  _options: ArenaRequestOptions = {},
): Promise<string> {
  // Arena Auto est un routeur côté API : ne pas choisir arbitrairement le
  // premier modèle direct renvoyé par /models (souvent non facturable).
  return normalizeArenaModel(config.model);
}

export async function requestArenaChat(
  config: ArenaConfig,
  messages: ChatMessage[],
  model: string,
  options: ArenaRequestOptions = {},
): Promise<ArenaChatResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const payload = await fetchJsonWithTimeout(
    `${config.baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: headers(config),
      body: JSON.stringify({
        model: normalizeArenaModel(model),
        messages,
        stream: false,
        // Arena refuse les requêtes sans borne de coût (billing_unbounded_request).
        max_tokens: options.maxOutputTokens ?? DEFAULT_ARENA_MAX_OUTPUT_TOKENS,
        ...(options.responseFormat === 'text'
          ? { temperature: 0.2 }
          : { response_format: { type: 'json_object' }, temperature: 0.15 }),
      }),
    },
    Math.min(options.timeoutMs ?? 10_000, 25_000),
    fetchImpl,
    options.preserveUpstreamStatus ?? false,
  );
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
