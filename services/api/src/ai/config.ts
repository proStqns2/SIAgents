import { AiHttpError } from './errors.js';

/** URL fournie par le cahier des charges ; elle reste configurable sans modifier le code. */
export const DEFAULT_ARENA_BASE_URL = 'https://api.arena.ai/v1';
export const ARENA_AUTO_MODEL = 'arena-auto';

/** `auto` est l’alias historique de configuration ; Arena attend `arena-auto`. */
export function normalizeArenaModel(value: string | undefined): string {
  const model = value?.trim();
  return !model || model.toLowerCase() === 'auto' ? ARENA_AUTO_MODEL : model;
}

export interface ArenaConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface ArenaRuntimeOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

function normalizeBaseUrl(value: string, env: NodeJS.ProcessEnv): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AiHttpError(500, 'ARENA_CONFIG_INVALID', 'ARENA_BASE_URL doit être une URL absolue valide.');
  }
  if (url.username || url.password) {
    throw new AiHttpError(500, 'ARENA_CONFIG_INVALID', 'ARENA_BASE_URL ne doit pas contenir d’identifiants.');
  }
  const sensitiveParameters = ['api_key', 'apikey', 'key', 'token', 'access_token', 'authorization'];
  if (sensitiveParameters.some((parameter) => url.searchParams.has(parameter))) {
    throw new AiHttpError(500, 'ARENA_CONFIG_INVALID', 'ARENA_BASE_URL ne doit pas contenir de clé ou de token dans sa query string.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AiHttpError(500, 'ARENA_CONFIG_INVALID', 'ARENA_BASE_URL doit utiliser HTTP ou HTTPS.');
  }
  if (url.protocol === 'http:' && env.NODE_ENV === 'production') {
    throw new AiHttpError(500, 'ARENA_CONFIG_INVALID', 'ARENA_BASE_URL doit utiliser HTTPS en production.');
  }
  return value.replace(/\/+$/, '');
}

/** Lit la configuration serveur sans jamais la sérialiser dans une réponse. */
export function getArenaConfig(env: NodeJS.ProcessEnv = process.env): ArenaConfig {
  // Arena_API est l’ancien nom de la variable Vercel. La lecture reste
  // strictement serveur ; ARENA_API_KEY est le nom recommandé pour les nouveaux déploiements.
  const apiKey = (env.ARENA_API_KEY?.trim() || env.Arena_API?.trim()) ?? '';
  if (!apiKey) {
    throw new AiHttpError(401, 'ARENA_KEY_MISSING', 'ARENA_API_KEY n’est pas configurée côté serveur.');
  }
  const baseUrl = normalizeBaseUrl(env.ARENA_BASE_URL?.trim() || DEFAULT_ARENA_BASE_URL, env);
  const model = normalizeArenaModel(env.ARENA_MODEL);
  return { apiKey, baseUrl, model };
}
