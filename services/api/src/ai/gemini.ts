import type { ArenaRuntimeOptions } from './config.js';
import { AiHttpError } from './errors.js';
import type { ChatMessage } from './prompt.js';

export const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface GeminiRequestOptions extends ArenaRuntimeOptions {
  timeoutMs?: number;
  /** La sonde de santé utilise un appel minimal. */
  probe?: boolean;
  responseFormat?: 'json' | 'text';
  maxOutputTokens?: number;
  /** MechAgent preserve les statuts 400/422/503 de l’amont. */
  preserveUpstreamStatus?: boolean;
}

export interface GeminiChatResult {
  content: string;
  model: string | null;
}

export interface GeminiHealthStatus {
  configured: boolean;
  reachable: boolean;
  model: string | null;
  error?: string;
}

interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

function normalizeBaseUrl(value: string, env: NodeJS.ProcessEnv): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AiHttpError(500, 'GEMINI_CONFIG_INVALID', 'GEMINI_BASE_URL doit être une URL absolue valide.');
  }
  if (url.username || url.password) {
    throw new AiHttpError(500, 'GEMINI_CONFIG_INVALID', 'GEMINI_BASE_URL ne doit pas contenir d’identifiants.');
  }
  const sensitiveParameters = ['api_key', 'apikey', 'key', 'token', 'access_token', 'authorization', 'x-goog-api-key'];
  if (sensitiveParameters.some((parameter) => url.searchParams.has(parameter))) {
    throw new AiHttpError(500, 'GEMINI_CONFIG_INVALID', 'GEMINI_BASE_URL ne doit pas contenir de clé dans sa query string.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AiHttpError(500, 'GEMINI_CONFIG_INVALID', 'GEMINI_BASE_URL doit utiliser HTTP ou HTTPS.');
  }
  if (url.protocol === 'http:' && env.NODE_ENV === 'production') {
    throw new AiHttpError(500, 'GEMINI_CONFIG_INVALID', 'GEMINI_BASE_URL doit utiliser HTTPS en production.');
  }
  return value.replace(/\/+$/, '');
}

/** Configuration serveur uniquement ; aucun modèle par défaut n’est inventé. */
export function getGeminiConfig(env: NodeJS.ProcessEnv = process.env): GeminiConfig {
  const apiKey = env.GEMINI_API_KEY?.trim() ?? '';
  const model = env.GEMINI_MODEL?.trim() ?? '';
  if (!apiKey) {
    throw new AiHttpError(401, 'GEMINI_KEY_MISSING', 'GEMINI_API_KEY n’est pas configurée côté serveur.');
  }
  if (!model) {
    throw new AiHttpError(500, 'GEMINI_MODEL_MISSING', 'GEMINI_MODEL doit nommer un modèle Gemini generateContent.');
  }
  return {
    apiKey,
    model,
    baseUrl: normalizeBaseUrl(env.GEMINI_BASE_URL?.trim() || DEFAULT_GEMINI_BASE_URL, env),
  };
}

function headers(config: GeminiConfig): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'x-goog-api-key': config.apiKey,
  };
}

function toGeminiParts(content: ChatMessage['content']): GeminiPart[] {
  if (typeof content === 'string') return [{ text: content }];
  return content.map((part) => {
    if (part.type === 'text') return { text: part.text };
    const match = /^data:([^;]+);base64,(.+)$/.exec(part.image_url.url);
    if (!match) {
      throw new AiHttpError(422, 'GEMINI_IMAGE_INVALID', 'Les images Gemini doivent être des data-URL base64.');
    }
    return { inlineData: { mimeType: match[1]!, data: match[2]! } };
  });
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch,
  preserveUpstreamStatus = false,
): Promise<unknown> {
  const controller = new AbortController();
  const delay = Math.max(1, timeoutMs);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new AiHttpError(504, 'GEMINI_TIMEOUT', 'Le service Gemini a dépassé le timeout.'));
    }, delay);
  });
  const timeoutError = () => new AiHttpError(504, 'GEMINI_TIMEOUT', 'Le service Gemini a dépassé le timeout.');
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
      if (controller.signal.aborted) throw timeoutError();
      throw new AiHttpError(502, 'GEMINI_INVALID_RESPONSE', 'La réponse Gemini n’est pas du JSON valide.');
    }
  } catch (error) {
    if (error instanceof AiHttpError) throw error;
    if (controller.signal.aborted) throw timeoutError();
    const detail = error instanceof Error ? error.message : 'erreur réseau';
    throw new AiHttpError(502, 'GEMINI_NETWORK_ERROR', `Impossible de joindre Gemini : ${detail}`);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function assertUpstreamOk(response: Response, preserveUpstreamStatus = false): void {
  if (response.ok) return;
  if (preserveUpstreamStatus && (response.status === 400 || response.status === 422 || response.status === 503)) {
    const code = response.status === 503 ? 'GEMINI_UPSTREAM_ERROR' : 'GEMINI_BAD_REQUEST';
    throw new AiHttpError(response.status, code, `Gemini a répondu avec le statut HTTP ${response.status}.`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new AiHttpError(401, 'GEMINI_UNAUTHORIZED', 'La clé Gemini est invalide ou non autorisée.');
  }
  if (response.status === 429) {
    throw new AiHttpError(429, 'GEMINI_RATE_LIMIT', 'Le quota ou le rate limit Gemini est atteint.');
  }
  if (response.status === 408 || response.status === 504) {
    throw new AiHttpError(504, 'GEMINI_TIMEOUT', 'Le service Gemini a expiré.');
  }
  if (response.status === 400 || response.status === 422) {
    throw new AiHttpError(422, 'GEMINI_BAD_REQUEST', 'La requête Gemini a été refusée par le fournisseur.');
  }
  throw new AiHttpError(502, 'GEMINI_UPSTREAM_ERROR', `Gemini a répondu avec le statut HTTP ${response.status}.`);
}

/** Traduit les messages ChatMessage vers le contrat generateContent de Gemini. */
export async function requestGeminiChat(
  config: GeminiConfig,
  messages: ChatMessage[],
  options: GeminiRequestOptions = {},
): Promise<GeminiChatResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const systemParts = messages.filter((message) => message.role === 'system').flatMap((message) => toGeminiParts(message.content));
  const contents = messages.filter((message) => message.role === 'user').map((message) => ({
    role: 'user',
    parts: toGeminiParts(message.content),
  }));
  if (contents.length === 0) {
    throw new AiHttpError(422, 'GEMINI_REQUEST_INVALID', 'Gemini attend au moins un message utilisateur.');
  }
  const payload = await fetchJsonWithTimeout(
    `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`,
    {
      method: 'POST',
      headers: headers(config),
      body: JSON.stringify({
        contents,
        ...(systemParts.length > 0 ? { systemInstruction: { parts: systemParts } } : {}),
        generationConfig: {
          temperature: 0.2,
          ...(options.probe ? { maxOutputTokens: 4 } : {}),
          ...(options.maxOutputTokens !== undefined ? { maxOutputTokens: options.maxOutputTokens } : {}),
          ...(options.responseFormat === 'json' ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    },
    Math.min(options.timeoutMs ?? 10_000, 25_000),
    fetchImpl,
    options.preserveUpstreamStatus ?? false,
  );
  if (typeof payload !== 'object' || payload === null || !('candidates' in payload) || !Array.isArray(payload.candidates)) {
    throw new AiHttpError(502, 'GEMINI_INVALID_RESPONSE', 'La réponse Gemini ne contient pas de candidates.');
  }
  const firstCandidate: unknown = payload.candidates[0];
  if (typeof firstCandidate !== 'object' || firstCandidate === null || !('content' in firstCandidate)) {
    throw new AiHttpError(502, 'GEMINI_INVALID_RESPONSE', 'Le candidat Gemini est invalide.');
  }
  const content: unknown = firstCandidate.content;
  if (typeof content !== 'object' || content === null || !('parts' in content) || !Array.isArray(content.parts)) {
    throw new AiHttpError(502, 'GEMINI_INVALID_RESPONSE', 'Le contenu Gemini est invalide.');
  }
  const text = content.parts.flatMap((part: unknown) => {
    if (typeof part !== 'object' || part === null || !('text' in part) || typeof part.text !== 'string') return [];
    return [part.text];
  });
  const responseModel = 'modelVersion' in payload && typeof payload.modelVersion === 'string' ? payload.modelVersion : null;
  return { content: text.join(''), model: responseModel };
}

/** Sonde explicite ; le statut ne contient jamais la clé API. */
export async function getGeminiHealth(options: GeminiRequestOptions = {}): Promise<GeminiHealthStatus> {
  const env = options.env ?? process.env;
  const configuredModel = env.GEMINI_MODEL?.trim() || null;
  if (!env.GEMINI_API_KEY?.trim() || !configuredModel) {
    const missingKey = !env.GEMINI_API_KEY?.trim();
    return {
      configured: false,
      reachable: false,
      model: configuredModel,
      error: missingKey
        ? 'GEMINI_API_KEY n’est pas configurée côté serveur.'
        : 'GEMINI_MODEL n’est pas configuré côté serveur.',
    };
  }
  try {
    const config = getGeminiConfig(env);
    await requestGeminiChat(config, [
      { role: 'system', content: 'Réponds uniquement avec OK.' },
      { role: 'user', content: 'Sonde de santé du service Gemini.' },
    ], { ...options, env, probe: true, timeoutMs: 5_000 });
    return { configured: true, reachable: true, model: config.model };
  } catch (error) {
    const aiError = error instanceof AiHttpError
      ? error
      : new AiHttpError(502, 'GEMINI_HEALTH_ERROR', 'Le test de connectivité Gemini a échoué.');
    return {
      configured: true,
      reachable: false,
      model: configuredModel,
      error: aiError.message,
    };
  }
}
