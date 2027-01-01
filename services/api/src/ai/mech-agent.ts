import {
  MechGenerationResultSchema,
  MechRequestSchema,
  type MechGenerationResult,
  type MechProvider,
  type MechRequest,
} from '@nexus-cad/unified-kernel';
import { getArenaConfig, type ArenaRuntimeOptions } from './config.js';
import { requestArenaChat, resolveArenaModel } from './arena-client.js';
import { getGeminiConfig, requestGeminiChat } from './gemini.js';
import { AiHttpError, zodIssues } from './errors.js';
import { buildMechMessages, type MechRepairContext } from './mech-prompt.js';
import type { ChatMessage } from './prompt.js';

// Keep the import surface explicit: this module is also used by Vercel and the
// Fastify server, so it must not import browser code.
export const MECH_GENERATION_TIMEOUT_MS = 45_000;

export interface MechRuntimeOptions extends ArenaRuntimeOptions {
  /** Test/deployment override; the production default remains 45 seconds. */
  timeoutMs?: number;
}

// The historical MechAgent route intentionally supports only these two
// providers. CADAM has its own route for OpenRouter and Anthropic; keeping
// this union explicit prevents those requests from being sent to Gemini.
type MechServerProvider = 'gemini' | 'arena';

interface ProviderChat {
  content: string;
  model: string;
}

function parseRequest(input: unknown): MechRequest {
  const parsed = MechRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AiHttpError(400, 'MECH_REQUEST_INVALID', 'La requête MechAgent est invalide.', {
      issues: zodIssues(parsed.error),
    });
  }
  return parsed.data;
}

function providerConfigured(provider: MechServerProvider, env: NodeJS.ProcessEnv): boolean {
  if (provider === 'arena') return Boolean(env.ARENA_API_KEY?.trim() || env.Arena_API?.trim());
  return Boolean((env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim()) && env.GEMINI_MODEL?.trim());
}

function providerOrder(requested: MechProvider | undefined, env: NodeJS.ProcessEnv): MechServerProvider[] {
  const arenaConfigured = providerConfigured('arena', env);
  if (requested === 'arena' || requested === 'arena-auto') return arenaConfigured ? ['arena'] : [];
  if (requested === 'openrouter' || requested === 'anthropic') return [];
  if (requested === 'gemini') return ['gemini', ...(arenaConfigured ? ['arena' as const] : [])];
  const order: MechServerProvider[] = ['gemini', 'arena'];
  return order.filter((provider) => providerConfigured(provider, env));
}

function geminiConfig(env: NodeJS.ProcessEnv) {
  // GOOGLE_API_KEY is an accepted server-side alias without changing the
  // behavior of the existing Gemini health/route consumers.
  return getGeminiConfig({
    ...env,
    GEMINI_API_KEY: env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim() || '',
  });
}

async function callProvider(
  provider: MechServerProvider,
  request: MechRequest,
  repair: MechRepairContext | undefined,
  options: MechRuntimeOptions,
  timeoutMs: number,
): Promise<ProviderChat> {
  const env = options.env ?? process.env;
  const messages: ChatMessage[] = buildMechMessages(request, repair);
  const common = {
    ...options,
    env,
    fetchImpl: options.fetchImpl ?? fetch,
    timeoutMs,
    preserveUpstreamStatus: true,
  };
  if (provider === 'arena') {
    const config = getArenaConfig(env);
    const model = await resolveArenaModel(config, common);
    const chat = await requestArenaChat(config, messages, model, { ...common, responseFormat: 'json' });
    return { content: chat.content, model: chat.model || model };
  }
  const config = geminiConfig(env);
  const chat = await requestGeminiChat(config, messages, {
    ...common,
    responseFormat: 'json',
    maxOutputTokens: 8_000,
  });
  return { content: chat.content, model: chat.model || config.model };
 }

function withinDeadline<T>(operation: Promise<T>, deadline: number, now: () => number, timeoutMs: number): Promise<T> {
  const remaining = deadline - now();
  if (remaining <= 0) {
    return Promise.reject(new AiHttpError(504, 'MECH_TIMEOUT', `Le délai global MechAgent de ${Math.round(timeoutMs / 1000)} secondes est dépassé.`));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    operation,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new AiHttpError(504, 'MECH_TIMEOUT', `Le délai global MechAgent de ${Math.round(timeoutMs / 1000)} secondes est dépassé.`)), remaining);
    }),
  ]).finally(() => { if (timer) clearTimeout(timer); });
}

function jsonCandidate(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('La réponse IA ne contient pas d’objet JSON.');
  return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
}

function validationMessage(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string {
  return error.issues.map((issue) => `${issue.path.map(String).join('.') || 'root'}: ${issue.message}`).join(' · ');
}

/** Parse and validate a provider response without trusting its provider fields. */
export function parseMechGenerationContent(
  content: string,
  providerUsed: MechServerProvider,
  modelUsed: string,
  requestedProvider?: MechProvider,
): MechGenerationResult {
  let candidate: unknown;
  try {
    candidate = jsonCandidate(content);
  } catch (error) {
    throw new AiHttpError(502, 'MECH_RESPONSE_INVALID', 'La réponse IA MechAgent n’est pas du JSON valide.', {
      issues: [{ path: 'root', message: error instanceof Error ? error.message : 'JSON invalide' }],
    });
  }
  if (typeof candidate === 'object' && candidate !== null && 'result' in candidate) {
    candidate = (candidate as { result: unknown }).result;
  }
  if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
    throw new AiHttpError(502, 'MECH_RESPONSE_INVALID', 'La réponse IA MechAgent doit être un objet JSON.');
  }
  const provider = requestedProvider === 'arena-auto' ? 'arena-auto' : providerUsed;
  const parsed = MechGenerationResultSchema.safeParse({
    ...candidate,
    providerUsed: provider,
    modelUsed,
  });
  if (!parsed.success) {
    throw new AiHttpError(502, 'MECH_RESPONSE_INVALID', `La réponse IA MechAgent ne respecte pas le contrat Zod : ${validationMessage(parsed.error)}`, {
      issues: zodIssues(parsed.error),
    });
  }
  return parsed.data;
}

function canFallback(error: AiHttpError): boolean {
  return error.status === 429 || error.status >= 500 || error.code === 'MECH_RESPONSE_INVALID';
}

function asAiError(error: unknown): AiHttpError {
  if (error instanceof AiHttpError) return error;
  return new AiHttpError(502, 'MECH_PROVIDER_ERROR', 'Le fournisseur IA MechAgent a renvoyé une erreur inattendue.');
}

/**
 * Generate a proposal only. The client must still show a diff and require
 * Accept/Rejeter/Inspecter before replacing the active SCAD model.
 */
export async function generateMechAgent(
  input: unknown,
  options: MechRuntimeOptions = {},
): Promise<MechGenerationResult> {
  const request = parseRequest(input);
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const started = now();
  const timeoutMs = Math.max(1, options.timeoutMs ?? MECH_GENERATION_TIMEOUT_MS);
  const deadline = started + timeoutMs;
  const providers = providerOrder(request.provider, env);
  if (providers.length === 0) {
    throw new AiHttpError(503, 'MECH_PROVIDERS_NOT_CONFIGURED', 'Aucun fournisseur MechAgent configuré côté serveur. Configurez Gemini ou Arena AI.');
  }

  const failures: string[] = [];
  let lastError: AiHttpError | undefined;
  for (const provider of providers) {
    let repair: MechRepairContext | undefined;
    let previousContent = '';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remaining = deadline - now();
      if (remaining <= 0) throw new AiHttpError(504, 'MECH_TIMEOUT', 'Le délai global MechAgent est dépassé.');
      try {
        const chat = await withinDeadline(
          callProvider(provider, request, repair, options, remaining),
          deadline,
          now,
          timeoutMs,
        );
        previousContent = chat.content;
        const result = parseMechGenerationContent(chat.content, provider, chat.model, request.provider);
        return result;
      } catch (error) {
        const aiError = asAiError(error);
        lastError = aiError;
        failures.push(`${provider}: ${aiError.code}`);
        if (aiError.code === 'MECH_RESPONSE_INVALID' && attempt === 0 && previousContent) {
          repair = {
            previousJson: previousContent,
            error: typeof aiError.details === 'object' && aiError.details !== null && 'issues' in aiError.details
              ? JSON.stringify(aiError.details.issues)
              : aiError.message,
          };
          continue;
        }
        if (canFallback(aiError) && provider !== providers.at(-1)) {
          break;
        }
        throw aiError;
      }
    }
  }
  throw lastError ?? new AiHttpError(503, 'MECH_PROVIDER_ERROR', 'Aucun fournisseur MechAgent n’a pu générer une proposition.');
}

export function toMechErrorResponse(error: unknown): { status: number; body: {
  error: { code: string; message: string; details?: unknown };
} } {
  if (error instanceof AiHttpError) {
    return { status: error.status, body: { error: { code: error.code, message: error.message, details: error.details } } };
  }
  return {
    status: 500,
    body: { error: { code: 'MECH_INTERNAL_ERROR', message: 'Erreur interne du service MechAgent.' } },
  };
}
