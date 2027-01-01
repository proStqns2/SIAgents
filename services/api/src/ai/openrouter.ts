import type { ArenaRuntimeOptions } from './config.js';
import { AiHttpError } from './errors.js';
import type { ChatMessage } from './prompt.js';

export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export interface OpenRouterConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface OpenRouterRequestOptions extends ArenaRuntimeOptions {
  timeoutMs?: number;
  /** La sonde de santé utilise une completion minimale. */
  probe?: boolean;
  responseFormat?: 'json' | 'text';
  maxOutputTokens?: number;
}

export interface OpenRouterChatResult {
  content: string;
  model: string | null;
}

export interface OpenRouterHealthStatus {
  configured: boolean;
  reachable: boolean;
  model: string | null;
  error?: string;
}

function normalizeBaseUrl(value: string, env: NodeJS.ProcessEnv): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AiHttpError(500, 'OPENROUTER_CONFIG_INVALID', 'OPENROUTER_BASE_URL doit être une URL absolue valide.');
  }
  if (url.username || url.password) {
    throw new AiHttpError(500, 'OPENROUTER_CONFIG_INVALID', 'OPENROUTER_BASE_URL ne doit pas contenir d’identifiants.');
  }
  const sensitiveParameters = ['api_key', 'apikey', 'key', 'token', 'access_token', 'authorization'];
  if (sensitiveParameters.some((parameter) => url.searchParams.has(parameter))) {
    throw new AiHttpError(500, 'OPENROUTER_CONFIG_INVALID', 'OPENROUTER_BASE_URL ne doit pas contenir de clé dans sa query string.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AiHttpError(500, 'OPENROUTER_CONFIG_INVALID', 'OPENROUTER_BASE_URL doit utiliser HTTP ou HTTPS.');
  }
  if (url.protocol === 'http:' && env.NODE_ENV === 'production') {
    throw new AiHttpError(500, 'OPENROUTER_CONFIG_INVALID', 'OPENROUTER_BASE_URL doit utiliser HTTPS en production.');
  }
  return value.replace(/\/+$/, '');
}

/** Configuration serveur uniquement ; le modèle doit être connu du routeur. */
export function getOpenRouterConfig(env: NodeJS.ProcessEnv = process.env): OpenRouterConfig {
  const apiKey = env.OPENROUTER_API_KEY?.trim() ?? '';
  const model = env.OPENROUTER_MODEL?.trim() ?? '';
  if (!apiKey) {
    throw new AiHttpError(401, 'OPENROUTER_KEY_MISSING', 'OPENROUTER_API_KEY n’est pas configurée côté serveur.');
  }
  if (!model) {
    throw new AiHttpError(500, 'OPENROUTER_MODEL_MISSING', 'OPENROUTER_MODEL doit nommer un modèle OpenRouter.');
  }
  return {
    apiKey,
    model,
    baseUrl: normalizeBaseUrl(env.OPENROUTER_BASE_URL?.trim() || DEFAULT_OPENROUTER_BASE_URL, env),
  };
}

function headers(config: OpenRouterConfig): Record<string, string> {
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
      throw new AiHttpError(504, 'OPENROUTER_TIMEOUT', 'Le service OpenRouter a dépassé le timeout.');
    }
    if (error instanceof AiHttpError) throw error;
    const detail = error instanceof Error ? error.message : 'erreur réseau';
    throw new AiHttpError(502, 'OPENROUTER_NETWORK_ERROR', `Impossible de joindre OpenRouter : ${detail}`);
  } finally {
    clearTimeout(timeout);
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new AiHttpError(502, 'OPENROUTER_INVALID_RESPONSE', 'La réponse OpenRouter n’est pas du JSON valide.');
  }
}

function assertUpstreamOk(response: Response): void {
  if (response.ok) return;
  if (response.status === 401 || response.status === 403) {
    throw new AiHttpError(401, 'OPENROUTER_UNAUTHORIZED', 'La clé OpenRouter est invalide ou non autorisée.');
  }
  if (response.status === 429) {
    throw new AiHttpError(429, 'OPENROUTER_RATE_LIMIT', 'Le quota ou le rate limit OpenRouter est atteint.');
  }
  if (response.status === 408 || response.status === 504) {
    throw new AiHttpError(504, 'OPENROUTER_TIMEOUT', 'Le service OpenRouter a expiré.');
  }
  if (response.status === 400 || response.status === 422) {
    throw new AiHttpError(422, 'OPENROUTER_BAD_REQUEST', 'La requête OpenRouter a été refusée par le fournisseur.');
  }
  throw new AiHttpError(502, 'OPENROUTER_UPSTREAM_ERROR', `OpenRouter a répondu avec le statut HTTP ${response.status}.`);
}

/** Appelle l’API Chat Completions d’OpenRouter sans exposer la clé au client. */
export async function requestOpenRouterChat(
  config: OpenRouterConfig,
  messages: ChatMessage[],
  options: OpenRouterRequestOptions = {},
): Promise<OpenRouterChatResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchWithTimeout(
    `${config.baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: headers(config),
      body: JSON.stringify({
        model: config.model,
        messages,
        stream: false,
        ...(options.probe ? { max_tokens: 4 } : { temperature: 0.2 }),
        ...(options.maxOutputTokens !== undefined ? { max_tokens: options.maxOutputTokens } : {}),
        ...(options.responseFormat === 'json' ? { response_format: { type: 'json_object' } } : {}),
      }),
    },
    Math.min(options.timeoutMs ?? 10_000, 25_000),
    fetchImpl,
  );
  assertUpstreamOk(response);
  const payload = await readJson(response);
  if (typeof payload !== 'object' || payload === null || !('choices' in payload) || !Array.isArray(payload.choices)) {
    throw new AiHttpError(502, 'OPENROUTER_INVALID_RESPONSE', 'La réponse OpenRouter ne contient pas de choices.');
  }
  const firstChoice: unknown = payload.choices[0];
  if (typeof firstChoice !== 'object' || firstChoice === null || !('message' in firstChoice)) {
    throw new AiHttpError(502, 'OPENROUTER_INVALID_RESPONSE', 'Le choix OpenRouter est invalide.');
  }
  const message: unknown = firstChoice.message;
  if (typeof message !== 'object' || message === null || !('content' in message) || typeof message.content !== 'string') {
    throw new AiHttpError(502, 'OPENROUTER_INVALID_RESPONSE', 'Le contenu OpenRouter doit être une chaîne.');
  }
  const responseModel = 'model' in payload && typeof payload.model === 'string' ? payload.model : null;
  return { content: message.content, model: responseModel };
}

/** Sonde explicite ; aucune réponse de chat n’est fabriquée localement. */
export async function getOpenRouterHealth(options: OpenRouterRequestOptions = {}): Promise<OpenRouterHealthStatus> {
  const env = options.env ?? process.env;
  const configuredModel = env.OPENROUTER_MODEL?.trim() || null;
  if (!env.OPENROUTER_API_KEY?.trim() || !configuredModel) {
    const missingKey = !env.OPENROUTER_API_KEY?.trim();
    return {
      configured: false,
      reachable: false,
      model: configuredModel,
      error: missingKey
        ? 'OPENROUTER_API_KEY n’est pas configurée côté serveur.'
        : 'OPENROUTER_MODEL n’est pas configuré côté serveur.',
    };
  }
  try {
    const config = getOpenRouterConfig(env);
    await requestOpenRouterChat(config, [
      { role: 'system', content: 'Réponds uniquement avec OK.' },
      { role: 'user', content: 'Sonde de santé du routeur OpenRouter.' },
    ], { ...options, env, probe: true, timeoutMs: 5_000 });
    return { configured: true, reachable: true, model: config.model };
  } catch (error) {
    const aiError = error instanceof AiHttpError
      ? error
      : new AiHttpError(502, 'OPENROUTER_HEALTH_ERROR', 'Le test de connectivité OpenRouter a échoué.');
    return {
      configured: true,
      reachable: false,
      model: configuredModel,
      error: aiError.message,
    };
  }
}
