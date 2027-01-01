import {
  HuggingFaceHealthSchema,
  type HuggingFaceHealth,
} from '@nexus-cad/unified-kernel';
import type { ArenaRuntimeOptions } from './config.js';
import { AiHttpError } from './errors.js';
import type { ChatMessage } from './prompt.js';

export const DEFAULT_HUGGINGFACE_BASE_URL = 'https://router.huggingface.co/v1';

export interface HuggingFaceConfig {
  token: string;
  baseUrl: string;
  model: string;
}

export interface HuggingFaceRequestOptions extends ArenaRuntimeOptions {
  timeoutMs?: number;
  /** La sonde de santé utilise une completion minimale, sans format JSON imposé. */
  probe?: boolean;
  /** Les appels blueprint restent en JSON ; le chat Doom demande du texte brut. */
  responseFormat?: 'json' | 'text';
}

export interface HuggingFaceChatResult {
  content: string;
  model: string | null;
}

function normalizeBaseUrl(value: string, env: NodeJS.ProcessEnv): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AiHttpError(500, 'HF_CONFIG_INVALID', 'HF_BASE_URL doit être une URL absolue valide.');
  }
  if (url.username || url.password) {
    throw new AiHttpError(500, 'HF_CONFIG_INVALID', 'HF_BASE_URL ne doit pas contenir d’identifiants.');
  }
  const sensitiveParameters = ['api_key', 'apikey', 'key', 'token', 'access_token', 'authorization'];
  if (sensitiveParameters.some((parameter) => url.searchParams.has(parameter))) {
    throw new AiHttpError(500, 'HF_CONFIG_INVALID', 'HF_BASE_URL ne doit pas contenir de clé ou de token dans sa query string.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AiHttpError(500, 'HF_CONFIG_INVALID', 'HF_BASE_URL doit utiliser HTTP ou HTTPS.');
  }
  if (url.protocol === 'http:' && env.NODE_ENV === 'production') {
    throw new AiHttpError(500, 'HF_CONFIG_INVALID', 'HF_BASE_URL doit utiliser HTTPS en production.');
  }
  return value.replace(/\/+$/, '');
}

/** Configuration serveur uniquement ; le token n’est jamais returned au client. */
export function getHuggingFaceConfig(env: NodeJS.ProcessEnv = process.env): HuggingFaceConfig {
  const token = (env.HF_TOKEN?.trim() || env.HUGGINGFACEHUB_API_TOKEN?.trim()) ?? '';
  const model = env.HF_MODEL?.trim() ?? '';
  if (!token) {
    throw new AiHttpError(401, 'HF_KEY_MISSING', 'HF_TOKEN n’est pas configurée côté serveur.');
  }
  if (!model) {
    throw new AiHttpError(500, 'HF_MODEL_MISSING', 'HF_MODEL doit nommer un modèle compatible Chat Completions.');
  }
  return {
    token,
    model,
    baseUrl: normalizeBaseUrl(env.HF_BASE_URL?.trim() || DEFAULT_HUGGINGFACE_BASE_URL, env),
  };
}

function headers(config: HuggingFaceConfig): Record<string, string> {
  return {
    Accept: 'application/json',
    Authorization: `Bearer ${config.token}`,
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
      throw new AiHttpError(504, 'HF_TIMEOUT', 'Le service Hugging Face a dépassé le timeout.');
    }
    if (error instanceof AiHttpError) throw error;
    const detail = error instanceof Error ? error.message : 'erreur réseau';
    throw new AiHttpError(502, 'HF_NETWORK_ERROR', `Impossible de joindre Hugging Face : ${detail}`);
  } finally {
    clearTimeout(timeout);
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new AiHttpError(502, 'HF_INVALID_RESPONSE', 'La réponse Hugging Face n’est pas du JSON valide.');
  }
}

function assertUpstreamOk(response: Response): void {
  if (response.ok) return;
  if (response.status === 401 || response.status === 403) {
    throw new AiHttpError(401, 'HF_UNAUTHORIZED', 'Le token Hugging Face est invalide ou ne permet pas Inference Providers.');
  }
  if (response.status === 429) {
    throw new AiHttpError(429, 'HF_RATE_LIMIT', 'Le quota ou le rate limit Hugging Face est atteint.');
  }
  if (response.status === 408 || response.status === 504) {
    throw new AiHttpError(504, 'HF_TIMEOUT', 'Le service Hugging Face a expiré.');
  }
  if (response.status === 400 || response.status === 422) {
    throw new AiHttpError(422, 'HF_BAD_REQUEST', 'La requête Hugging Face a été refusée par le fournisseur.');
  }
  throw new AiHttpError(502, 'HF_UPSTREAM_ERROR', `Hugging Face a répondu avec le statut HTTP ${response.status}.`);
}

/**
 * Adaptateur Chat Completions du routeur HF. Le modèle reste dans le corps
 * JSON, comme l’exige l’API ; aucune clé n’est placée dans l’URL.
 */
export async function requestHuggingFaceChat(
  config: HuggingFaceConfig,
  messages: ChatMessage[],
  options: HuggingFaceRequestOptions = {},
): Promise<HuggingFaceChatResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: false,
    ...(options.probe ? { max_tokens: 4 } : options.responseFormat === 'text' ? {
      temperature: 0.2,
    } : {
      response_format: { type: 'json_object' },
      temperature: 0.15,
    }),
  };
  const response = await fetchWithTimeout(
    `${config.baseUrl}/chat/completions`,
    { method: 'POST', headers: headers(config), body: JSON.stringify(body) },
    Math.min(options.timeoutMs ?? 10_000, 25_000),
    fetchImpl,
  );
  assertUpstreamOk(response);
  const payload = await readJson(response);
  if (typeof payload !== 'object' || payload === null || !('choices' in payload) || !Array.isArray(payload.choices)) {
    throw new AiHttpError(502, 'HF_INVALID_RESPONSE', 'La réponse Hugging Face ne contient pas de choices.');
  }
  const firstChoice: unknown = payload.choices[0];
  if (typeof firstChoice !== 'object' || firstChoice === null || !('message' in firstChoice)) {
    throw new AiHttpError(502, 'HF_INVALID_RESPONSE', 'Le choix Hugging Face est invalide.');
  }
  const message: unknown = firstChoice.message;
  if (typeof message !== 'object' || message === null || !('content' in message) || typeof message.content !== 'string') {
    throw new AiHttpError(502, 'HF_INVALID_RESPONSE', 'Le contenu Hugging Face doit être une chaîne.');
  }
  const responseModel = 'model' in payload && typeof payload.model === 'string' ? payload.model : null;
  return { content: message.content, model: responseModel };
}

/** Sonde explicite et non exposée dans le bundle frontend. */
export async function getHuggingFaceHealth(options: HuggingFaceRequestOptions = {}): Promise<HuggingFaceHealth> {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const token = env.HF_TOKEN?.trim() || env.HUGGINGFACEHUB_API_TOKEN?.trim() || '';
  const configuredModel = env.HF_MODEL?.trim() || null;
  if (!token || !configuredModel) {
    return HuggingFaceHealthSchema.parse({
      configured: false,
      reachable: false,
      latencyMs: null,
      model: configuredModel,
      capabilities: ['blueprint-chat'],
      error: !token ? 'HF_TOKEN n’est pas configurée côté serveur.' : 'HF_MODEL n’est pas configuré côté serveur.',
    });
  }
  const started = now();
  try {
    const config = getHuggingFaceConfig(env);
    await requestHuggingFaceChat(config, [
      { role: 'system', content: 'Réponds uniquement avec OK.' },
      { role: 'user', content: 'Sonde de santé du routeur Hugging Face.' },
    ], { ...options, probe: true, timeoutMs: 5_000 });
    return HuggingFaceHealthSchema.parse({
      configured: true,
      reachable: true,
      latencyMs: Math.max(0, now() - started),
      model: config.model,
      capabilities: ['blueprint-chat'],
    });
  } catch (error) {
    const aiError = error instanceof AiHttpError
      ? error
      : new AiHttpError(502, 'HF_HEALTH_ERROR', 'Le test de connectivité Hugging Face a échoué.');
    return HuggingFaceHealthSchema.parse({
      configured: true,
      reachable: false,
      latencyMs: Math.max(0, now() - started),
      model: configuredModel,
      capabilities: ['blueprint-chat'],
      error: aiError.message,
    });
  }
}
