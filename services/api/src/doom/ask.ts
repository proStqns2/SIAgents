import {
  DoomAskRequestSchema,
  DoomAskResponseSchema,
  type DoomAskRequest,
  type DoomAskResponse,
  type DoomProvider,
} from '@nexus-cad/unified-kernel';
import { requestArenaChat, resolveArenaModel } from '../ai/arena-client.js';
import { getArenaConfig, type ArenaRuntimeOptions } from '../ai/config.js';
import { AiHttpError, zodIssues } from '../ai/errors.js';
import { getHuggingFaceConfig, requestHuggingFaceChat } from '../ai/huggingface.js';
import { getGeminiConfig, requestGeminiChat } from '../ai/gemini.js';
import { getOpenRouterConfig, requestOpenRouterChat } from '../ai/openrouter.js';
import { buildDoomMessages } from './prompt.js';

export type AskDoomOptions = ArenaRuntimeOptions;

function parseRequest(input: unknown): DoomAskRequest {
  const parsed = DoomAskRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AiHttpError(422, 'DOOM_REQUEST_INVALID', 'La requête Doom Solutions est invalide.', {
      issues: zodIssues(parsed.error),
    });
  }
  return parsed.data;
}

function getProvider(env: NodeJS.ProcessEnv, requested?: DoomProvider): DoomProvider {
  const value = requested ?? (env.DOOM_AI_DEFAULT_PROVIDER?.trim().toLowerCase()
    || env.NEXUS_AI_DEFAULT_PROVIDER?.trim().toLowerCase()
    || 'arena');
  if (value === 'arena' || value === 'huggingface' || value === 'gemini' || value === 'openrouter') return value;
  throw new AiHttpError(500, 'DOOM_PROVIDER_INVALID', 'DOOM_AI_DEFAULT_PROVIDER doit valoir arena, huggingface, gemini ou openrouter.');
}

function parseAnswer(content: string): string {
  const answer = content.trim();
  if (!answer) {
    throw new AiHttpError(422, 'DOOM_AI_RESPONSE_INVALID', 'Le fournisseur IA a renvoyé une réponse vide.');
  }
  return answer;
}

/** Appelle le fournisseur configuré côté serveur ; aucune réponse n’est générée localement. */
export async function askDoom(input: unknown, options: AskDoomOptions = {}): Promise<DoomAskResponse> {
  const request = parseRequest(input);
  const env = options.env ?? process.env;
  const provider = getProvider(env, request.provider);
  const now = options.now ?? Date.now;
  const started = now();
  const fetchImpl = options.fetchImpl ?? fetch;
  let model: string;
  let content: string;

  const messages = buildDoomMessages(request);
  switch (provider) {
    case 'arena': {
      const config = getArenaConfig(env);
      model = await resolveArenaModel(config, { ...options, env, fetchImpl });
      const chat = await requestArenaChat(config, messages, model, {
        ...options,
        env,
        fetchImpl,
        responseFormat: 'text',
        timeoutMs: 25_000,
      });
      content = chat.content;
      model = chat.model || model;
      break;
    }
    case 'huggingface': {
      const config = getHuggingFaceConfig(env);
      model = config.model;
      const chat = await requestHuggingFaceChat(config, messages, {
        ...options,
        env,
        fetchImpl,
        responseFormat: 'text',
        timeoutMs: 25_000,
      });
      content = chat.content;
      model = chat.model || model;
      break;
    }
    case 'gemini': {
      const config = getGeminiConfig(env);
      model = config.model;
      const chat = await requestGeminiChat(config, messages, {
        ...options,
        env,
        fetchImpl,
        timeoutMs: 25_000,
      });
      content = chat.content;
      model = chat.model || model;
      break;
    }
    case 'openrouter': {
      const config = getOpenRouterConfig(env);
      model = config.model;
      const chat = await requestOpenRouterChat(config, messages, {
        ...options,
        env,
        fetchImpl,
        timeoutMs: 25_000,
      });
      content = chat.content;
      model = chat.model || model;
      break;
    }
  }

  const response = DoomAskResponseSchema.safeParse({
    answer: parseAnswer(content),
    modelUsed: model,
    latencyMs: Math.max(0, now() - started),
    provider,
    domain: request.domain,
  });
  if (!response.success) {
    throw new AiHttpError(422, 'DOOM_RESPONSE_INVALID', 'La réponse Doom Solutions est invalide.', {
      issues: zodIssues(response.error),
    });
  }
  return response.data;
}
